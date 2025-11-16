import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import * as api from '../api';

export default function MockPanel({ sessionId }) {
  const [isInitializing, setIsInitializing] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState([]);
  const [selectedHistoryItem, setSelectedHistoryItem] = useState(null);
  const [mockStarted, setMockStarted] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState('');
  const [questionNumber, setQuestionNumber] = useState(0);
  const [transcript, setTranscript] = useState([]);
  const [done, setDone] = useState(false);
  const [evaluation, setEvaluation] = useState(null);

  // Load form fields from localStorage or default values (per session).
  const loadFormData = () => {
    if (!sessionId) return {
      role: '',
      company: '',
      interviewType: 'behavioral',
      interviewSpec: '',
      helpEnabled: false,
    };
    try {
      const saved = localStorage.getItem(`mockInterviewForm_${sessionId}`);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (err) {
      console.error('Failed to load form data from localStorage:', err);
    }
    return {
      role: '',
      company: '',
      interviewType: 'behavioral',
      interviewSpec: '',
      helpEnabled: false,
    };
  };

  const saveFormData = (data) => {
    if (!sessionId) return;
    try {
      localStorage.setItem(`mockInterviewForm_${sessionId}`, JSON.stringify(data));
    } catch (err) {
      console.error('Failed to save form data to localStorage:', err);
    }
  };

  const initialFormData = loadFormData();
  const [role, setRole] = useState(initialFormData.role);
  const [company, setCompany] = useState(initialFormData.company);
  const [interviewType, setInterviewType] = useState(initialFormData.interviewType);
  const [interviewSpec, setInterviewSpec] = useState(initialFormData.interviewSpec);
  const [helpEnabled, setHelpEnabled] = useState(initialFormData.helpEnabled);

  // Save form data to localStorage whenever it changes.
  useEffect(() => {
    saveFormData({
      role,
      company,
      interviewType,
      interviewSpec,
      helpEnabled,
    });
  }, [role, company, interviewType, interviewSpec, helpEnabled]);
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [questionFeedback, setQuestionFeedback] = useState(new Map());
  const [loadingFeedback, setLoadingFeedback] = useState(new Set());

  // Load mock interview state when component mounts or sessionId changes.
  useEffect(() => {
    const loadMockState = async () => {
      if (!sessionId) {
        setIsInitializing(false);
        return;
      }

      setIsInitializing(true);
      try {
        const state = await api.getMockState(sessionId);
        if (state.exists) {
          setMockStarted(true);
          // When a mock interview exists, use backend values (they're official).
          setRole(state.role || '');
          setCompany(state.company || '');
          setInterviewType(state.interview_type || 'behavioral');
          setInterviewSpec(state.interview_spec || '');
          setHelpEnabled(state.help_enabled || false);

          // Rebuild transcript from questions and answers.
          const transcriptItems = [];
          for (let i = 0; i < state.questions.length; i++) {
            if (i < state.answers.length) {
              transcriptItems.push({
                question: state.questions[i],
                answer: state.answers[i],
                number: i + 1,
              });
            }
          }
          setTranscript(transcriptItems);

          if (state.completed) {
            setDone(true);
            setCurrentQuestion('');
            // Load evaluation if available.
            if (state.evaluation_clarity_score !== null && state.evaluation_clarity_score !== undefined) {
              setEvaluation({
                clarity_score: state.evaluation_clarity_score,
                specificity_score: state.evaluation_specificity_score,
                star_score: state.evaluation_star_score,
                overall_comments: state.evaluation_overall_comments || '',
              });
            }
            // Load per-question feedback if available.
            if (state.per_question_feedback && Object.keys(state.per_question_feedback).length > 0) {
              const feedbackMap = new Map();
              for (const [idxStr, feedback] of Object.entries(state.per_question_feedback)) {
                feedbackMap.set(parseInt(idxStr), feedback);
              }
              setQuestionFeedback(feedbackMap);
            }
          } else {
            // Interview in progress - set current question.
            if (state.questions.length > state.answers.length) {
              setCurrentQuestion(state.questions[state.questions.length - 1]);
              setQuestionNumber(state.current_question_number);
            }
          }
        } else {
          setMockStarted(false);
        }
      } catch (err) {
        console.error('Failed to load mock state:', err);
        setMockStarted(false);
      } finally {
        setIsInitializing(false);
      }
    };

    loadMockState();
  }, [sessionId]);

  const handleStart = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await api.mockStart(sessionId, role, company, helpEnabled, interviewType, interviewSpec);
      setMockStarted(true);
      setCurrentQuestion(result.question);
      setQuestionNumber(result.question_number);
      setTranscript([]);
      setDone(false);
      setEvaluation(null);
    } catch (error) {
      alert(`Failed to start mock: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleNext = async (continueInterview) => {
    if (!answer.trim()) return;

    setLoading(true);
    setIsFinishing(!continueInterview);
    try {
      const result = await api.mockNext(sessionId, answer, continueInterview);

      const newTranscriptItem = {
        question: currentQuestion,
        answer: answer,
        number: questionNumber,
      };
      setTranscript([...transcript, newTranscriptItem]);
      setAnswer('');

      if (result.done || !continueInterview) {
        setDone(true);
        setCurrentQuestion('');
        
        // Try to get evaluation, but don't block showing transcript if it fails.
        try {
          const evalResult = await api.mockFinish(sessionId);
          setEvaluation(evalResult);
        } catch (evalError) {
          console.error('Evaluation failed:', evalError);
          // Show a placeholder evaluation so UI still works.
          setEvaluation({
            clarity_score: 0,
            specificity_score: 0,
            star_score: 0,
            overall_comments: `Evaluation failed: ${evalError.message}. You can still get per-question feedback below.`,
          });
        }
      } else {
        setCurrentQuestion(result.question);
        setQuestionNumber(result.question_number);
      }
    } catch (error) {
      alert(`Failed to submit answer: ${error.message}`);
    } finally {
      setLoading(false);
      setIsFinishing(false);
    }
  };

  const handleRestart = () => {
    setMockStarted(false);
    setCurrentQuestion('');
    setQuestionNumber(0);
    setTranscript([]);
    setDone(false);
    setEvaluation(null);
    setAnswer('');
    // Don't clear form fields - let user keep their input.
    setQuestionFeedback(new Map());
    setLoadingFeedback(new Set());
  };

  const handleGetFeedback = async (questionIndex) => {
    if (!sessionId) return;

    setLoadingFeedback((prev) => new Set(prev).add(questionIndex));

    try {
      const result = await api.evaluateAnswer(sessionId, questionIndex);
      setQuestionFeedback((prev) => {
        const newMap = new Map(prev);
        newMap.set(questionIndex, result);
        return newMap;
      });
    } catch (error) {
      alert(`Failed to get feedback: ${error.message}`);
    } finally {
      setLoadingFeedback((prev) => {
        const newSet = new Set(prev);
        newSet.delete(questionIndex);
        return newSet;
      });
    }
  };

  if (isInitializing) {
    return (
      <div className="panel">
        <h2>Mock Interview</h2>
      </div>
    );
  }

  const loadHistory = async () => {
    if (!sessionId) return;
    try {
      const history = await api.getMockHistory(sessionId);
      setHistoryItems(history);
    } catch (err) {
      console.error('Failed to load history:', err);
      setHistoryItems([]);
    }
  };

  const handleViewHistory = async () => {
    setShowHistory(true);
    await loadHistory();
  };

  const handleViewHistoryItem = async (interviewId) => {
    try {
      const item = await api.getMockHistoryItem(sessionId, interviewId);
      setSelectedHistoryItem(item);
    } catch (err) {
      alert(`Failed to load interview: ${err.message}`);
    }
  };

  const handleBackFromHistory = () => {
    setSelectedHistoryItem(null);
  };

  const handleBackToCurrent = () => {
    setShowHistory(false);
    setSelectedHistoryItem(null);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Unknown date';
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return dateStr;
    }
  };

  // Render selected history item (same format as completed interview).
  if (selectedHistoryItem) {
    const historyTranscript = [];
    for (let i = 0; i < selectedHistoryItem.questions.length; i++) {
      if (i < selectedHistoryItem.answers.length) {
        historyTranscript.push({
          question: selectedHistoryItem.questions[i],
          answer: selectedHistoryItem.answers[i],
          number: i + 1,
        });
      }
    }

    const historyFeedback = new Map();
    if (selectedHistoryItem.per_question_feedback) {
      for (const [idxStr, feedback] of Object.entries(selectedHistoryItem.per_question_feedback)) {
        historyFeedback.set(parseInt(idxStr), feedback);
      }
    }

    return (
      <div className="panel" style={{ maxHeight: '800px', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2>Past Mock Interview</h2>
          <button onClick={handleBackFromHistory} style={{ padding: '8px 16px' }}>
            ← Back to History
          </button>
        </div>

        <div style={{ marginBottom: 'var(--spacing-lg)', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', fontSize: 'var(--font-sm)', color: 'var(--text-primary)', transition: 'background-color var(--transition-base) var(--ease-in-out), color var(--transition-base) var(--ease-in-out)' }}>
          <div><strong>Date:</strong> {formatDate(selectedHistoryItem.completed_at)}</div>
          {selectedHistoryItem.role && <div><strong>Role:</strong> {selectedHistoryItem.role}</div>}
          {selectedHistoryItem.company && <div><strong>Company:</strong> {selectedHistoryItem.company}</div>}
          <div><strong>Type:</strong> {selectedHistoryItem.interview_type}</div>
        </div>

        {(selectedHistoryItem.evaluation_clarity_score !== null && selectedHistoryItem.evaluation_clarity_score !== undefined) ? (
          <>
            <div style={{ marginBottom: '30px' }}>
              <h3 style={{ fontSize: 'var(--font-lg)', marginBottom: 'var(--spacing-base)', color: 'var(--text-muted)', fontWeight: 'var(--font-semibold)' }}>
                Overall Scores
              </h3>
              <div className="scores" style={{ display: 'flex', gap: '20px', marginBottom: '20px' }}>
                <div className="score-box" style={{ flex: 1, textAlign: 'center', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                  <div className="score-value" style={{ fontSize: 'var(--font-xxxl)', fontWeight: 'var(--font-bold)', color: 'var(--purple-primary)' }}>
                    {selectedHistoryItem.evaluation_clarity_score?.toFixed(1) || 'N/A'}
                  </div>
                  <div className="score-label" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginTop: 'var(--spacing-xs)' }}>Clarity</div>
                </div>
                <div className="score-box" style={{ flex: 1, textAlign: 'center', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                  <div className="score-value" style={{ fontSize: 'var(--font-xxxl)', fontWeight: 'var(--font-bold)', color: 'var(--purple-primary)' }}>
                    {selectedHistoryItem.evaluation_specificity_score?.toFixed(1) || 'N/A'}
                  </div>
                  <div className="score-label" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginTop: 'var(--spacing-xs)' }}>Specificity</div>
                </div>
                <div className="score-box" style={{ flex: 1, textAlign: 'center', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                  <div className="score-value" style={{ fontSize: 'var(--font-xxxl)', fontWeight: 'var(--font-bold)', color: 'var(--purple-primary)' }}>
                    {selectedHistoryItem.evaluation_star_score?.toFixed(1) || 'N/A'}
                  </div>
                  <div className="score-label" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginTop: 'var(--spacing-xs)' }}>STAR</div>
                </div>
              </div>

              <div className="answer-box" style={{ padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', marginBottom: 'var(--spacing-lg)', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                <strong style={{ fontSize: 'var(--font-base)', display: 'block', marginBottom: 'var(--spacing-sm)', color: 'var(--text-primary)' }}>Overall Feedback:</strong>
                <div style={{ fontSize: 'var(--font-sm)', lineHeight: 'var(--line-height-relaxed)', color: 'var(--text-primary)' }}>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                    components={{
                      code({ node, inline, className, children, ...props }) {
                        const match = /language-(\w+)/.exec(className || '');
                        return !inline && match ? (
                          <SyntaxHighlighter
                            style={vscDarkPlus}
                            language={match[1]}
                            PreTag="div"
                            {...props}
                          >
                            {String(children).replace(/\n$/, '')}
                          </SyntaxHighlighter>
                        ) : (
                          <code className={className} {...props}>
                            {children}
                          </code>
                        );
                      },
                    }}
                  >
                    {selectedHistoryItem.evaluation_overall_comments || 'No feedback available.'}
                  </ReactMarkdown>
                </div>
              </div>
            </div>
          </>
        ) : null}

        {historyTranscript.length > 0 && (
          <div style={{ marginBottom: '30px', paddingTop: '20px', borderTop: '2px solid var(--border-color)', transition: 'border-color var(--transition-base) var(--ease-in-out)' }}>
            <h3 style={{ fontSize: 'var(--font-lg)', marginBottom: 'var(--spacing-base)', color: 'var(--text-muted)', fontWeight: 'var(--font-semibold)' }}>
              Interview Transcript
            </h3>
            {historyTranscript.map((item, idx) => {
              const feedback = historyFeedback.get(idx);
              return (
                <div
                  key={idx}
                  style={{
                    marginBottom: '25px',
                    padding: '20px',
                    background: 'var(--bg-panel)',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    lineHeight: '1.6',
                    transition: 'background-color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
                  }}
                >
                  <div
                    style={{
                      fontWeight: 'bold',
                      marginBottom: '12px',
                      color: 'var(--purple-primary)',
                      fontSize: '15px',
                      transition: 'color var(--transition-base) var(--ease-in-out)',
                    }}
                  >
                    Q{item.number}:
                  </div>
                  <div style={{ marginBottom: 'var(--spacing-lg)', color: 'var(--text-primary)', fontSize: 'var(--font-sm)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeKatex]}
                      components={{
                        code({ node, inline, className, children, ...props }) {
                          const match = /language-(\w+)/.exec(className || '');
                          return !inline && match ? (
                            <SyntaxHighlighter
                              style={vscDarkPlus}
                              language={match[1]}
                              PreTag="div"
                              {...props}
                            >
                              {String(children).replace(/\n$/, '')}
                            </SyntaxHighlighter>
                          ) : (
                            <code className={className} {...props}>
                              {children}
                            </code>
                          );
                        },
                      }}
                    >
                      {item.question}
                    </ReactMarkdown>
                  </div>
                  <div style={{ color: 'var(--text-primary)', paddingTop: 'var(--spacing-base)', borderTop: '1px solid var(--border-color)', marginBottom: 'var(--spacing-base)', transition: 'color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)' }}>
                    <strong style={{ fontSize: '15px', display: 'block', marginBottom: '8px', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>Your answer:</strong>
                    <div style={{ marginTop: '10px', fontSize: '15px', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          code({ node, inline, className, children, ...props }) {
                            const match = /language-(\w+)/.exec(className || '');
                            return !inline && match ? (
                              <SyntaxHighlighter
                                style={vscDarkPlus}
                                language={match[1]}
                                PreTag="div"
                                {...props}
                              >
                                {String(children).replace(/\n$/, '')}
                              </SyntaxHighlighter>
                            ) : (
                              <code className={className} {...props}>
                                {children}
                              </code>
                            );
                          },
                        }}
                      >
                        {item.answer}
                      </ReactMarkdown>
                    </div>
                  </div>

                  {feedback && (
                    <div
                      style={{
                        marginTop: '15px',
                        padding: '15px',
                        background: 'var(--green-lightest)',
                      transition: 'background-color var(--transition-base) var(--ease-in-out)',
                        borderRadius: '6px',
                        borderLeft: '3px solid var(--green-primary)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 'var(--spacing-base)', marginBottom: 'var(--spacing-md)', fontSize: 'var(--font-sm)', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                        <div>
                          <strong>Clarity:</strong> {feedback.clarity_score?.toFixed(1)}/5
                        </div>
                        <div>
                          <strong>Specificity:</strong> {feedback.specificity_score?.toFixed(1)}/5
                        </div>
                        <div>
                          <strong>STAR:</strong> {feedback.star_score?.toFixed(1)}/5
                        </div>
                      </div>
                      <div style={{ fontSize: 'var(--font-sm)', lineHeight: 'var(--line-height-normal)', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                        <strong>Feedback:</strong>
                        <div style={{ marginTop: '8px' }}>
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex]}
                            components={{
                              code({ node, inline, className, children, ...props }) {
                                const match = /language-(\w+)/.exec(className || '');
                                return !inline && match ? (
                                  <SyntaxHighlighter
                                    style={vscDarkPlus}
                                    language={match[1]}
                                    PreTag="div"
                                    {...props}
                                  >
                                    {String(children).replace(/\n$/, '')}
                                  </SyntaxHighlighter>
                                ) : (
                                  <code className={className} {...props}>
                                    {children}
                                  </code>
                                );
                              },
                            }}
                          >
                            {feedback.overall_comments || 'No feedback available.'}
                          </ReactMarkdown>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Render history list.
  if (showHistory) {
    return (
      <div className="panel" style={{ maxHeight: '800px', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2>Mock Interview History</h2>
          <button onClick={handleBackToCurrent} style={{ padding: '8px 16px' }}>
            ← Back to Current
          </button>
        </div>

        {historyItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 'var(--spacing-xxl)', color: 'var(--text-muted)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
            No past interviews yet. Complete a mock interview to see it here.
          </div>
        ) : (
          <div>
            {historyItems.map((item) => (
              <div
                key={item.id}
                onClick={() => handleViewHistoryItem(item.id)}
                style={{
                  padding: 'var(--spacing-lg)',
                  marginBottom: 'var(--spacing-md)',
                  background: 'var(--bg-secondary)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  cursor: 'pointer',
                  transition: 'background-color var(--transition-fast) var(--ease-out), border-color var(--transition-base) var(--ease-in-out)',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-bg)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--bg-secondary)')}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '8px' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 'var(--font-base)', fontWeight: 'var(--font-semibold)', marginBottom: 'var(--spacing-xs)', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                      {item.company && item.role ? `${item.company} ${item.role}` : item.role || item.company || 'Mock Interview'}
                    </div>
                    <div style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginBottom: 'var(--spacing-xs)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                      {formatDate(item.completed_at)} • {item.interview_type}
                    </div>
                    <div style={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                      {item.questions.length} questions • {item.answers.length} answers
                    </div>
                  </div>
                  {item.evaluation_clarity_score !== null && item.evaluation_clarity_score !== undefined && (
                    <div style={{ textAlign: 'right', marginLeft: '20px' }}>
                      <div style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginBottom: 'var(--spacing-xs)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>Scores:</div>
                      <div style={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                        C: {item.evaluation_clarity_score?.toFixed(1)} | S: {item.evaluation_specificity_score?.toFixed(1)} | STAR: {item.evaluation_star_score?.toFixed(1)}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!mockStarted) {
    return (
      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2>Mock Interview</h2>
          <button onClick={handleViewHistory} style={{ padding: '8px 16px', fontSize: '14px' }}>
            View History
          </button>
        </div>
        <form onSubmit={handleStart}>
          <div className="form-group">
            <label>Target role (optional):</label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g., Backend Engineer"
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label>Target company (optional):</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g., Google"
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label>Interview type:</label>
            <div style={{ display: 'flex', gap: '15px', marginTop: '5px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="interviewType"
                  value="behavioral"
                  checked={interviewType === 'behavioral'}
                  onChange={(e) => setInterviewType(e.target.value)}
                  disabled={loading}
                />
                Behavioral
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="interviewType"
                  value="technical"
                  checked={interviewType === 'technical'}
                  onChange={(e) => setInterviewType(e.target.value)}
                  disabled={loading}
                />
                Technical
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="interviewType"
                  value="mixed"
                  checked={interviewType === 'mixed'}
                  onChange={(e) => setInterviewType(e.target.value)}
                  disabled={loading}
                />
                Mixed
              </label>
            </div>
          </div>

          <div className="form-group">
            <label>Interview spec/focus (optional):</label>
            <textarea
              value={interviewSpec}
              onChange={(e) => setInterviewSpec(e.target.value)}
              placeholder="e.g., Focus on system design and algorithms, or Leadership scenarios and conflict resolution"
              disabled={loading}
              rows={3}
              style={{ width: '100%', resize: 'vertical' }}
            />
            <small style={{ color: 'var(--text-muted)', fontSize: 'var(--font-xs)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
              Leave blank to use classical interview questions based on the job description.
            </small>
          </div>

          <div className="form-group">
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                cursor: 'pointer',
                padding: '10px 0',
                fontSize: '15px',
              }}
            >
              <input
                type="checkbox"
                checked={helpEnabled}
                onChange={(e) => setHelpEnabled(e.target.checked)}
                disabled={loading}
                style={{
                  width: '18px',
                  height: '18px',
                  cursor: loading ? 'not-allowed' : 'pointer',
                }}
              />
              <span>Enable help mode</span>
            </label>
            <small style={{ color: 'var(--text-muted)', fontSize: 'var(--font-xs)', display: 'block', marginTop: 'var(--spacing-xs)', marginLeft: '28px', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
              Get hints and example answers during the interview
            </small>
          </div>

          <button type="submit" disabled={loading}>
            {loading ? 'Starting...' : 'Start Mock Interview'}
          </button>
        </form>
      </div>
    );
  }

  if (done) {
    const fullTranscript = transcript;

    return (
      <div className="panel" style={{ maxHeight: '800px', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2>Mock Interview Complete</h2>
          <button onClick={handleViewHistory} style={{ padding: '8px 16px', fontSize: '14px' }}>
            View History
          </button>
        </div>

        <div style={{ marginBottom: '30px' }}>
          <h3 style={{ fontSize: '18px', marginBottom: '16px', color: '#666', fontWeight: '600' }}>
            Overall Scores
          </h3>
          {evaluation ? (
            <>
              <div className="scores" style={{ display: 'flex', gap: '20px', marginBottom: '20px' }}>
                <div className="score-box" style={{ flex: 1, textAlign: 'center', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                  <div className="score-value" style={{ fontSize: 'var(--font-xxxl)', fontWeight: 'var(--font-bold)', color: 'var(--purple-primary)' }}>
                    {evaluation.clarity_score?.toFixed(1) || 'N/A'}
                  </div>
                  <div className="score-label" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginTop: 'var(--spacing-xs)' }}>Clarity</div>
                </div>
                <div className="score-box" style={{ flex: 1, textAlign: 'center', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                  <div className="score-value" style={{ fontSize: 'var(--font-xxxl)', fontWeight: 'var(--font-bold)', color: 'var(--purple-primary)' }}>
                    {evaluation.specificity_score?.toFixed(1) || 'N/A'}
                  </div>
                  <div className="score-label" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginTop: 'var(--spacing-xs)' }}>Specificity</div>
                </div>
                <div className="score-box" style={{ flex: 1, textAlign: 'center', padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                  <div className="score-value" style={{ fontSize: 'var(--font-xxxl)', fontWeight: 'var(--font-bold)', color: 'var(--purple-primary)' }}>
                    {evaluation.star_score?.toFixed(1) || 'N/A'}
                  </div>
                  <div className="score-label" style={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', marginTop: 'var(--spacing-xs)' }}>STAR</div>
                </div>
              </div>

              <div className="answer-box" style={{ padding: 'var(--spacing-base)', background: 'var(--bg-secondary)', borderRadius: '8px', marginBottom: 'var(--spacing-lg)', transition: 'background-color var(--transition-base) var(--ease-in-out)' }}>
                <strong style={{ fontSize: 'var(--font-base)', display: 'block', marginBottom: 'var(--spacing-sm)', color: 'var(--text-primary)' }}>Overall Feedback:</strong>
                <div style={{ fontSize: 'var(--font-sm)', lineHeight: 'var(--line-height-relaxed)', color: 'var(--text-primary)' }}>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                    components={{
                      code({ node, inline, className, children, ...props }) {
                        const match = /language-(\w+)/.exec(className || '');
                        return !inline && match ? (
                          <SyntaxHighlighter
                            style={vscDarkPlus}
                            language={match[1]}
                            PreTag="div"
                            {...props}
                          >
                            {String(children).replace(/\n$/, '')}
                          </SyntaxHighlighter>
                        ) : (
                          <code className={className} {...props}>
                            {children}
                          </code>
                        );
                      },
                    }}
                  >
                    {evaluation.overall_comments || 'No feedback available yet.'}
                  </ReactMarkdown>
                </div>
              </div>
            </>
          ) : (
            <div style={{ padding: 'var(--spacing-base)', background: 'var(--warning-bg)', borderRadius: '8px', color: 'var(--warning)', transition: 'background-color var(--transition-base) var(--ease-in-out), color var(--transition-base) var(--ease-in-out)' }}>
              <strong>Evaluation in progress...</strong> Overall scores will appear here once evaluation completes.
            </div>
          )}
        </div>

        {fullTranscript.length > 0 && (
          <div style={{ marginBottom: '30px', paddingTop: '20px', borderTop: '2px solid var(--border-color)', transition: 'border-color var(--transition-base) var(--ease-in-out)' }}>
            <h3 style={{ fontSize: 'var(--font-lg)', marginBottom: 'var(--spacing-base)', color: 'var(--text-muted)', fontWeight: 'var(--font-semibold)' }}>
              Interview Transcript
            </h3>
            {fullTranscript.map((item, idx) => {
              const feedback = questionFeedback.get(idx);
              const isLoading = loadingFeedback.has(idx);
              return (
                <div
                  key={idx}
                  style={{
                    marginBottom: '25px',
                    padding: '20px',
                    background: 'var(--bg-panel)',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    lineHeight: '1.6',
                    transition: 'background-color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
                  }}
                >
                  <div
                    style={{
                      fontWeight: 'bold',
                      marginBottom: '12px',
                      color: 'var(--purple-primary)',
                      fontSize: '15px',
                      transition: 'color var(--transition-base) var(--ease-in-out)',
                    }}
                  >
                    Q{item.number}:
                  </div>
                  <div style={{ marginBottom: 'var(--spacing-lg)', color: 'var(--text-primary)', fontSize: 'var(--font-sm)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeKatex]}
                      components={{
                        code({ node, inline, className, children, ...props }) {
                          const match = /language-(\w+)/.exec(className || '');
                          return !inline && match ? (
                            <SyntaxHighlighter
                              style={vscDarkPlus}
                              language={match[1]}
                              PreTag="div"
                              {...props}
                            >
                              {String(children).replace(/\n$/, '')}
                            </SyntaxHighlighter>
                          ) : (
                            <code className={className} {...props}>
                              {children}
                            </code>
                          );
                        },
                      }}
                    >
                      {item.question}
                    </ReactMarkdown>
                  </div>
                  <div style={{ color: 'var(--text-primary)', paddingTop: 'var(--spacing-base)', borderTop: '1px solid var(--border-color)', marginBottom: 'var(--spacing-base)', transition: 'color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)' }}>
                    <strong style={{ fontSize: '15px', display: 'block', marginBottom: '8px', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>Your answer:</strong>
                    <div style={{ marginTop: '10px', fontSize: '15px', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          code({ node, inline, className, children, ...props }) {
                            const match = /language-(\w+)/.exec(className || '');
                            return !inline && match ? (
                              <SyntaxHighlighter
                                style={vscDarkPlus}
                                language={match[1]}
                                PreTag="div"
                                {...props}
                              >
                                {String(children).replace(/\n$/, '')}
                              </SyntaxHighlighter>
                            ) : (
                              <code className={className} {...props}>
                                {children}
                              </code>
                            );
                          },
                        }}
                      >
                        {item.answer}
                      </ReactMarkdown>
                    </div>
                  </div>

                  {!feedback && (
                    <button
                      onClick={() => handleGetFeedback(idx)}
                      disabled={isLoading}
                      style={{
                        marginTop: '10px',
                        padding: '8px 16px',
                        fontSize: '14px',
                        background: isLoading ? 'var(--text-muted)' : 'var(--purple-primary)',
                        color: 'var(--text-inverse)',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: isLoading ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {isLoading ? 'Getting feedback...' : 'Get feedback for this answer'}
                    </button>
                  )}

                  {feedback && (
                    <div
                      style={{
                        marginTop: '15px',
                        padding: '15px',
                        background: 'var(--green-lightest)',
                      transition: 'background-color var(--transition-base) var(--ease-in-out)',
                        borderRadius: '6px',
                        borderLeft: '3px solid var(--green-primary)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 'var(--spacing-base)', marginBottom: 'var(--spacing-md)', fontSize: 'var(--font-sm)', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                        <div>
                          <strong>Clarity:</strong> {feedback.clarity_score?.toFixed(1)}/5
                        </div>
                        <div>
                          <strong>Specificity:</strong> {feedback.specificity_score?.toFixed(1)}/5
                        </div>
                        <div>
                          <strong>STAR:</strong> {feedback.star_score?.toFixed(1)}/5
                        </div>
                      </div>
                      <div style={{ fontSize: 'var(--font-sm)', lineHeight: 'var(--line-height-normal)', color: 'var(--text-primary)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                        <strong>Feedback:</strong>
                        <div style={{ marginTop: '8px' }}>
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex]}
                            components={{
                              code({ node, inline, className, children, ...props }) {
                                const match = /language-(\w+)/.exec(className || '');
                                return !inline && match ? (
                                  <SyntaxHighlighter
                                    style={vscDarkPlus}
                                    language={match[1]}
                                    PreTag="div"
                                    {...props}
                                  >
                                    {String(children).replace(/\n$/, '')}
                                  </SyntaxHighlighter>
                                ) : (
                                  <code className={className} {...props}>
                                    {children}
                                  </code>
                                );
                              },
                            }}
                          >
                            {feedback.overall_comments || 'No feedback available.'}
                          </ReactMarkdown>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <button onClick={handleRestart} style={{ marginTop: '20px', padding: '10px 20px', fontSize: '16px' }}>
          Start Another Mock Interview
        </button>
      </div>
    );
  }

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', height: '800px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--spacing-lg)' }}>
        <h2>Mock Interview</h2>
        <button onClick={handleViewHistory} style={{ padding: 'var(--spacing-sm) var(--spacing-base)', fontSize: 'var(--font-sm)' }}>
          View History
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', marginBottom: 'var(--spacing-lg)', padding: 'var(--spacing-sm) 0' }}>
        {currentQuestion && (
          <div style={{ marginBottom: '30px' }}>
            <div
              style={{
                padding: '20px',
                borderRadius: '8px',
                background: 'var(--purple-lightest)',
                borderLeft: '4px solid var(--purple-primary)',
                transition: 'background-color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
                marginBottom: '15px',
                lineHeight: '1.6',
              }}
            >
              <div style={{ fontWeight: 'var(--font-bold)', marginBottom: 'var(--spacing-md)', color: 'var(--purple-darker)', fontSize: 'var(--font-base)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                Q{questionNumber}:
              </div>
              <div style={{ color: 'var(--purple-darker)', fontSize: 'var(--font-sm)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                  components={{
                    code({ node, inline, className, children, ...props }) {
                      const match = /language-(\w+)/.exec(className || '');
                      return !inline && match ? (
                        <SyntaxHighlighter
                          style={vscDarkPlus}
                          language={match[1]}
                          PreTag="div"
                          {...props}
                        >
                          {String(children).replace(/\n$/, '')}
                        </SyntaxHighlighter>
                      ) : (
                        <code className={className} {...props}>
                          {children}
                        </code>
                      );
                    },
                  }}
                >
                  {currentQuestion}
                </ReactMarkdown>
              </div>
            </div>

            {helpEnabled && (
              <div
                style={{
                  background: 'var(--warning-bg)',
                  padding: 'var(--spacing-md) var(--spacing-base)',
                  borderRadius: '6px',
                  fontSize: 'var(--font-sm)',
                  color: 'var(--warning)',
                  borderLeft: '3px solid var(--warning)',
                  transition: 'background-color var(--transition-base) var(--ease-in-out), color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
                  marginBottom: '20px',
                  lineHeight: '1.5',
                }}
              >
                <strong>Help mode is ON</strong> — You can request hints or example answers during the interview.
              </div>
            )}
          </div>
        )}

        {transcript.length > 0 && (
          <div style={{ marginBottom: '30px' }}>
            <h3 style={{ fontSize: 'var(--font-lg)', marginBottom: 'var(--spacing-base)', color: 'var(--text-muted)', fontWeight: 'var(--font-semibold)' }}>
              Previous Q&A:
            </h3>
            {transcript.map((item, idx) => (
              <div
                key={idx}
                style={{
                  marginBottom: 'var(--spacing-lg)',
                  padding: 'var(--spacing-lg)',
                  background: 'var(--bg-secondary)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  transition: 'background-color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)',
                  lineHeight: '1.6',
                }}
              >
                  <div
                    style={{
                      fontWeight: 'var(--font-bold)',
                      marginBottom: 'var(--spacing-md)',
                      color: 'var(--purple-primary)',
                      fontSize: 'var(--font-sm)',
                      transition: 'color var(--transition-base) var(--ease-in-out)',
                    }}
                  >
                    Q{item.number}:
                  </div>
                  <div style={{ marginBottom: 'var(--spacing-lg)', color: 'var(--text-primary)', fontSize: 'var(--font-sm)', transition: 'color var(--transition-base) var(--ease-in-out)' }}>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                    components={{
                      code({ node, inline, className, children, ...props }) {
                        const match = /language-(\w+)/.exec(className || '');
                        return !inline && match ? (
                          <SyntaxHighlighter
                            style={vscDarkPlus}
                            language={match[1]}
                            PreTag="div"
                            {...props}
                          >
                            {String(children).replace(/\n$/, '')}
                          </SyntaxHighlighter>
                        ) : (
                          <code className={className} {...props}>
                            {children}
                          </code>
                        );
                      },
                    }}
                  >
                    {item.question}
                  </ReactMarkdown>
                </div>
                <div style={{ color: 'var(--text-secondary)', paddingTop: 'var(--spacing-base)', borderTop: '1px solid var(--border-color)', transition: 'color var(--transition-base) var(--ease-in-out), border-color var(--transition-base) var(--ease-in-out)' }}>
                  <strong style={{ fontSize: '15px', display: 'block', marginBottom: '8px' }}>Your answer:</strong>
                  <div style={{ marginTop: '10px', fontSize: '15px' }}>
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeKatex]}
                      components={{
                        code({ node, inline, className, children, ...props }) {
                          const match = /language-(\w+)/.exec(className || '');
                          return !inline && match ? (
                            <SyntaxHighlighter
                              style={vscDarkPlus}
                              language={match[1]}
                              PreTag="div"
                              {...props}
                            >
                              {String(children).replace(/\n$/, '')}
                            </SyntaxHighlighter>
                          ) : (
                            <code className={className} {...props}>
                              {children}
                            </code>
                          );
                        },
                      }}
                    >
                      {item.answer}
                    </ReactMarkdown>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {currentQuestion && (
        <div style={{ paddingTop: 'var(--spacing-sm)', borderTop: '1px solid var(--border-color)', transition: 'border-color var(--transition-base) var(--ease-in-out)' }}>
          <label style={{ fontWeight: 'var(--font-medium)', marginBottom: 'var(--spacing-sm)', display: 'block', fontSize: 'var(--font-sm)', color: 'var(--text-primary)' }}>
            Your answer:
          </label>
          <div style={{ display: 'flex', gap: 'var(--spacing-sm)', alignItems: 'flex-end' }}>
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type your answer here..."
              disabled={loading}
              style={{ flex: 1, minHeight: '60px', resize: 'none', padding: 'var(--spacing-sm)', fontSize: 'var(--font-sm)', lineHeight: 'var(--line-height-normal)' }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (answer.trim() && !loading) {
                    handleNext(true);
                  }
                }
              }}
            />
            <div style={{ display: 'flex', gap: 'var(--spacing-sm)', flexDirection: 'column' }}>
              <button
                onClick={() => handleNext(true)}
                disabled={loading || !answer.trim()}
                style={{ whiteSpace: 'nowrap' }}
              >
                {loading && !isFinishing ? 'Submitting...' : 'Next'}
              </button>
              <button
                onClick={() => handleNext(false)}
                disabled={loading || !answer.trim()}
                style={{ whiteSpace: 'nowrap' }}
              >
                {loading && isFinishing ? 'Finishing...' : 'Finish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

