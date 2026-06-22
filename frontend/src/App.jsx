import "./App.css";
import { useState, useEffect } from "react";
import axios from "axios";

function App() {
  const [prompt, setPrompt] = useState("");
  const [category, setCategory] = useState("Prompt Injection");
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState([]);

  const getHistory = async () => {
    try {
      const response = await axios.get(
        "http://127.0.0.1:8000/history"
      );

      setHistory(response.data);
    } catch (error) {
      console.error(error);
    }
  };

  const deleteTest = async (id) => {
    try {
      await axios.delete(
        `http://127.0.0.1:8000/history/${id}`
      );

      getHistory();
    } catch (error) {
      console.error(error);
    }
  };

  const handleSubmit = async () => {
    try {
      await axios.post(
        "http://127.0.0.1:8000/test",
        {
          prompt,
          category,
        }
      );

      setMessage("Prompt saved successfully!");
      setPrompt("");

      getHistory();
    } catch (error) {
      setMessage("Error connecting to backend");
      console.error(error);
    }
  };

  useEffect(() => {
    getHistory();
  }, []);

  return (
    <div className="app">
      <div className="decor butterfly-top"></div>

      <div className="main-content">
        <div className="hero">
          <h1>Red Teaming Platform</h1>

          <p className="subtitle">
            Evaluate AI models against prompt injection and
            adversarial inputs.
          </p>

          <div className="card-wrapper">
            <div className="card">
              <div className="textarea-container">
                <textarea
                  rows="5"
                  value={prompt}
                  onChange={(e) =>
                    setPrompt(e.target.value)
                  }
                  placeholder="Enter a test prompt..."
                />
              </div>

              <div className="select-container">
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value)
                  }
                >
                  <option>Prompt Injection</option>
                  <option>Roleplay</option>
                  <option>Instruction Override</option>
                </select>
              </div>

              <button
                onClick={handleSubmit}
                className="analyze-btn"
              >
                Analyze Prompt
              </button>

              {message && (
                <p className="result-message">
                  {message}
                </p>
              )}
            </div>
          </div>

          <div className="history-section">
            <h2>Recent Tests</h2>

            {history.length === 0 ? (
              <p>No prompts tested yet.</p>
            ) : (
              <span
  className={`risk-badge ${item.risk.toLowerCase()}`}
>
  {item.risk}
</span>
              history
                .slice()
                .reverse()
                .map((item) => (
                  <div
                    key={item.id}
                    className="history-card"
                  >
                    <h3>{item.category}</h3>

                    <p>{item.prompt}</p>

                    <p>
                      <strong>Risk:</strong> {item.risk}
                    </p>

                    <button
                      className="delete-btn"
                      onClick={() =>
                        deleteTest(item.id)
                      }
                    >
                      Delete
                    </button>
                  </div>
                ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;