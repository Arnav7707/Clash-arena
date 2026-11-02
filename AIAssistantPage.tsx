import { useState, useEffect } from "react";
import { getSupabase } from "../lib/supabase";

export default function AIAssistantPage() {
  const [messages, setMessages] = useState<Array<{ role: string; content: string }>>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [aiState, setAiState] = useState<any>(null);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    fetchAIState();
  }, []);

  async function fetchAIState() {
    try {
      const supabase = getSupabase();
      const { data } = await supabase.rpc("get_ai_assistant_state");
      setAiState(data);
    } catch (error) {
      console.error(error);
    }
  }

  async function toggleAI() {
    setStopping(true);
    try {
      const supabase = getSupabase();
      if (aiState?.status === "STOPPED") {
        await supabase.rpc("start_ai_assistant");
      } else {
        await supabase.rpc("stop_ai_assistant");
      }
      await fetchAIState();
    } catch (error) {
      console.error(error);
    } finally {
      setStopping(false);
    }
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setLoading(true);

    try {
      const supabase = getSupabase();
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/super-admin-ai`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${currentSession?.access_token}`,
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY || "",
          },
          body: JSON.stringify({ message: userMessage }),
        }
      );

      const data = await response.json();
      
      if (response.status === 429 || data.error === "FREE_LIMIT_REACHED") {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: "⚠️ FREE_LIMIT_REACHED: OpenRouter free model quota exhausted. No paid models used." },
        ]);
      } else if (!response.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `❌ Error: ${data.error || "Failed"}` },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.response },
        ]);
      }
    } catch (error: any) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `❌ Error: ${error.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 h-[calc(100dvh-200px)] flex flex-col">
      <div>
        <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
          🤖 Super Admin AI Assistant
        </h2>
        <p className="text-sm text-gray-400">OpenRouter • mistralai/mistral-7b-instruct:free</p>
      </div>

      <div className="flex items-center justify-between p-3 rounded-xl border border-blue-500/30 bg-gradient-to-r from-blue-950/40 to-purple-950/40">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              aiState?.status === "STOPPED" ? "bg-red-400" : "bg-green-400 animate-pulse"
            }`}
          />
          <span className="text-sm font-semibold">
            {aiState?.status === "STOPPED" ? "Emergency Stop Active" : "AI Active"}
          </span>
        </div>
        <button
          onClick={toggleAI}
          disabled={stopping}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
            aiState?.status === "STOPPED"
              ? "bg-green-500/10 border border-green-500/30 text-green-400"
              : "bg-red-500/10 border border-red-500/30 text-red-400"
          } disabled:opacity-50`}
        >
          {stopping ? "..." : aiState?.status === "STOPPED" ? "Start AI" : "Emergency Stop"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3 p-4 rounded-xl border border-blue-500/30 bg-black/40">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 text-sm mt-8">
            Ask the Super Admin AI anything...
          </div>
        )}
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[80%] p-3 rounded-xl ${
                msg.role === "user"
                  ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white"
                  : "bg-gray-800 text-gray-100"
              }`}
            >
              <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-800 p-3 rounded-xl">
              <div className="flex gap-1">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0.1s" }}></div>
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
              </div>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={sendMessage} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={aiState?.status === "STOPPED" ? "AI is stopped" : "Type your message..."}
          disabled={loading || aiState?.status === "STOPPED"}
          className="flex-1 px-4 py-3 rounded-xl bg-black/40 border border-blue-500/30 text-white placeholder-gray-500 focus:outline-none focus:border-blue-400 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || aiState?.status === "STOPPED"}
          className="px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Send
        </button>
      </form>
    </div>
  );
}
