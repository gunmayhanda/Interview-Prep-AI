import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import * as api from '../api';

export default function LearnPanel({ sessionId }) {
  // Load form fields from localStorage or default values.
  const loadFormData = () => {
    if (!sessionId) return { days: '7', spec: '' };
    try {
      const saved = localStorage.getItem(`learnModeForm_${sessionId}`);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (err) {
      console.error('Failed to load form data from localStorage:', err);
    }
    return {
      days: '7',
      spec: '',
    };
  };

  const saveFormData = (data) => {
    if (!sessionId) return;
    try {
      localStorage.setItem(`learnModeForm_${sessionId}`, JSON.stringify(data));
    } catch (err) {
      console.error('Failed to save form data to localStorage:', err);
    }
  };

  const initialFormData = loadFormData();
  const [days, setDays] = useState(initialFormData.days);
  const [spec, setSpec] = useState(initialFormData.spec);
  const [plan, setPlan] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Save form data to localStorage whenever it changes.
  useEffect(() => {
    saveFormData({
      days,
      spec,
    });
  }, [days, spec]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    const daysNum = parseInt(days);
    if (isNaN(daysNum) || daysNum < 1 || daysNum > 90) {
      setError('Please enter a valid number of days (1-90)');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await api.learn(sessionId, daysNum, spec || null);
      setPlan(result.plan || 'No plan generated yet.');
    } catch (err) {
      setError(err.message);
      setPlan('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="panel">
      <h2>Learn Mode</h2>
      <p style={{ color: '#666', marginBottom: '20px' }}>
        Generate a personalized study plan based on your documents and learning goals.
      </p>

      <form onSubmit={handleGenerate}>
        <div className="form-group">
          <label>Timeframe (days):</label>
          <input
            type="text"
            value={days}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '' || /^\d+$/.test(val)) {
                setDays(val);
              }
            }}
            placeholder="7"
            disabled={loading}
            style={{ width: '100px' }}
          />
          <small style={{ display: 'block', marginTop: '5px', color: '#666' }}>
            Enter a number between 1 and 90
          </small>
        </div>

        <div className="form-group" style={{ marginTop: '20px' }}>
          <label>Learning focus (optional):</label>
          <textarea
            value={spec}
            onChange={(e) => setSpec(e.target.value)}
            placeholder="e.g., technical interview, behavioral questions, system design, STAR method, specific skills..."
            disabled={loading}
            style={{ minHeight: '80px', resize: 'vertical' }}
          />
          <small style={{ display: 'block', marginTop: '5px', color: '#666' }}>
            Describe what you want to learn or focus on. Leave empty for a general plan based on your documents.
          </small>
        </div>

        <button type="submit" disabled={loading}>
          {loading ? 'Generating...' : 'Generate Plan'}
        </button>
      </form>

      {error && <div className="error">{error}</div>}

      {plan && (
        <div className="answer-box" style={{ marginTop: '20px', padding: '20px' }}>
          <strong style={{ fontSize: '18px', display: 'block', marginBottom: '15px' }}>Study Plan:</strong>
          <div style={{ fontSize: '15px', lineHeight: '1.6', color: '#333' }}>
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
              {plan}
            </ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
}

