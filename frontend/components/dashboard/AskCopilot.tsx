"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * The mockup's "Ask TradeCopilot" input. Rather than duplicate the chat
 * transport here, it deep-links to /chat?q=… and the chat page submits the
 * question once on mount — one conversation store, one code path.
 */
export default function AskCopilot({ symbol }: { symbol: string }) {
  const router = useRouter();
  const [value, setValue] = useState("");

  function ask(question: string) {
    const text = question.trim();
    if (!text) return;

    router.push(`/chat?q=${encodeURIComponent(text)}`);
  }

  return (
    <section className="ask-copilot-section">
      <span className="ask-copilot-title">
        Ask the research assistant
      </span>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(value);
        }}
        className="ask-copilot-form"
      >
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={`What is the bias on ${symbol}?`}
          aria-label="Ask TradeCopilot a question"
          className="ask-copilot-input"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="ask-copilot-submit"
        >
          Ask
        </button>
      </form>

      <div className="ask-copilot-prompts">
        {[
          `Analyze ${symbol} structure.`,
          "Where is liquidity?",
          "Explain CHoCH.",
        ].map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => ask(example)}
            className="ask-copilot-prompt"
          >
            {example}
          </button>
        ))}
      </div>
    </section>
  );
}
