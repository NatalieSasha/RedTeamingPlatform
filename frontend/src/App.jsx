import { useState } from "react";
import axios from "axios";

function App() {
  const [prompt, setPrompt] = useState("");
  const [category, setCategory] = useState("Prompt Injection");
  const [message, setMessage] = useState("");

  const handleSubmit = async () => {
    try {
      const response = await axios.post(
        "http://127.0.0.1:8000/test",
        {
          prompt: prompt,
          category: category,
        }
      );

      setMessage(response.data.message);
    } catch (error) {
      setMessage("Error connecting to backend");
      console.error(error);
    }
  };

  return (
    <div>
      <h1>AIJailbreaker</h1>

      <textarea
        rows="5"
        cols="50"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Enter a prompt..."
      />

      <br />
      <br />

      <select
        value={category}
        onChange={(e) => setCategory(e.target.value)}
      >
        <option>Prompt Injection</option>
        <option>Roleplay</option>
        <option>Instruction Override</option>
      </select>

      <br />
      <br />

      <button onClick={handleSubmit}>
        Submit
      </button>

      <p>{message}</p>
    </div>
  );
}

export default App;