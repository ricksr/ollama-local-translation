/** Fake Ollama chat: uppercases every string it receives, and records each request. */
export function upperChat({ failAbove = Infinity, wrap = false } = {}) {
  const calls = [];
  const systems = [];
  const chat = async ({ system, user }) => {
    const input = JSON.parse(user);
    calls.push(input);
    systems.push(system);
    if (input.length > failAbove) return "Sorry, here is some prose instead of JSON.";
    const out = input.map((s) => s.toUpperCase());
    return wrap ? JSON.stringify({ translations: out }) : JSON.stringify(out);
  };
  return { chat, calls, systems };
}
