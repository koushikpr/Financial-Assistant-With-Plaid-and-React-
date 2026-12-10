import { FormEvent, Fragment, ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '../api';

type Proposal = {
  action: Record<string, unknown> & { type: string };
  summary: string;
  detail?: string;
  problem?: string;
};

type ProposalState = { status: 'idle' | 'applying' | 'applied' | 'failed' | 'dismissed'; message?: string };

type Message = {
  role: 'user' | 'assistant';
  content: string;
  proposals?: Array<Proposal & { state: ProposalState }>;
};

const STORAGE_KEY = 'finance-os.assistant';
const SUGGESTIONS = [
  'How am I doing on budgets this month?',
  'What did I spend the most on this quarter?',
  'Create a Pets category with a $100 budget',
  'What are my subscriptions costing me?',
];
const ACTION_ICON: Record<string, string> = {
  create_category: '＋',
  set_budget: '$',
  recategorize_merchant: '⇄',
  update_subscription: '↻',
};

function loadSaved(): { conversationId?: string; messages: Message[] } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { conversationId?: string; messages: Message[] }) : { messages: [] };
  } catch {
    return { messages: [] };
  }
}

/** Light formatting for model replies: paragraphs, "- " bullets, and **bold**. */
function Formatted({ text }: { text: string }) {
  const inline = (line: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : <Fragment key={index}>{part}</Fragment>,
    );
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={`ul-${blocks.length}`}>
          {bullets.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </ul>,
      );
      bullets = [];
    }
  };
  for (const line of text.split('\n')) {
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bullet) {
      bullets.push(bullet[1] ?? '');
      continue;
    }
    flush();
    if (line.trim()) blocks.push(<p key={`p-${blocks.length}`}>{inline(line.replace(/^#+\s*/, ''))}</p>);
  }
  flush();
  return <>{blocks}</>;
}

/**
 * Chat with the OpenRouter-backed assistant. It reads your data with tools and proposes changes
 * (new category, budget, recategorize merchant, subscription status) as cards you apply yourself.
 */
export function AssistantPanel({ onChanged, tall = false }: { onChanged?: () => void; tall?: boolean }) {
  const saved = useRef(loadSaved());
  const [messages, setMessages] = useState<Message[]>(saved.current.messages);
  const [conversationId, setConversationId] = useState<string | undefined>(saved.current.conversationId);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ conversationId, messages }));
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, conversationId]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setDraft('');
    setBusy(true);
    setMessages((current) => [...current, { role: 'user', content: message }]);
    try {
      const result = (await api.chat({ message, conversationId })) as {
        conversationId: string;
        reply: string;
        proposals?: Proposal[];
      };
      setConversationId(result.conversationId);
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: result.reply,
          proposals: result.proposals?.map((item) => ({ ...item, state: { status: 'idle' as const } })),
        },
      ]);
    } catch (err) {
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: err instanceof Error ? `Something went wrong: ${err.message}` : 'Something went wrong.' },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function setProposalState(messageIndex: number, proposalIndex: number, state: ProposalState) {
    setMessages((current) =>
      current.map((message, index) =>
        index !== messageIndex
          ? message
          : {
              ...message,
              proposals: message.proposals?.map((item, i) => (i === proposalIndex ? { ...item, state } : item)),
            },
      ),
    );
  }

  async function apply(messageIndex: number, proposalIndex: number) {
    const proposal = messages[messageIndex]?.proposals?.[proposalIndex];
    if (!proposal) return false;
    setProposalState(messageIndex, proposalIndex, { status: 'applying' });
    try {
      const result = (await api.applyAssistantAction(proposal.action)) as { message: string };
      setProposalState(messageIndex, proposalIndex, { status: 'applied', message: result.message });
      return true;
    } catch (err) {
      setProposalState(messageIndex, proposalIndex, {
        status: 'failed',
        message: err instanceof Error ? err.message : 'Could not apply',
      });
      return false;
    }
  }

  async function applyOne(messageIndex: number, proposalIndex: number) {
    if (await apply(messageIndex, proposalIndex)) onChanged?.();
  }

  async function applyAll(messageIndex: number) {
    const proposals = messages[messageIndex]?.proposals ?? [];
    let changed = false;
    // In order, so "create category" lands before "move transactions into it".
    for (let i = 0; i < proposals.length; i += 1) {
      const state = proposals[i]?.state.status;
      if (state === 'idle' || state === 'failed') changed = (await apply(messageIndex, i)) || changed;
    }
    if (changed) onChanged?.();
  }

  function reset() {
    setMessages([]);
    setConversationId(undefined);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <section className={`card ai-panel${tall ? ' tall' : ''}`} aria-label="AI assistant">
      <header className="ai-panel-head">
        <div>
          <h2>
            <span className="ai-spark" aria-hidden="true">
              ✦
            </span>
            Ask Finance OS
          </h2>
          <p className="muted">Answers from your own data. Changes wait for you to apply them.</p>
        </div>
        {messages.length > 0 && (
          <button type="button" className="sub-link" onClick={reset}>
            New chat
          </button>
        )}
      </header>

      <div className="ai-log" ref={logRef} aria-live="polite">
        {messages.length === 0 && (
          <div className="ai-suggestions">
            {SUGGESTIONS.map((item) => (
              <button key={item} type="button" className="cat-chip" onClick={() => void send(item)}>
                {item}
              </button>
            ))}
          </div>
        )}
        {messages.map((message, messageIndex) => {
          const open = message.proposals?.filter((item) => item.state.status === 'idle' || item.state.status === 'failed') ?? [];
          return (
            <div key={messageIndex} className={`ai-msg ${message.role}`}>
              <div className={`bubble ${message.role}`}>
                {message.role === 'assistant' ? <Formatted text={message.content} /> : message.content}
              </div>
              {message.proposals && message.proposals.length > 0 && (
                <div className="ai-actions">
                  {message.proposals.map((proposal, proposalIndex) => (
                    <div key={proposalIndex} className={`ai-action ${proposal.state.status}${proposal.problem ? ' warn' : ''}`}>
                      <span className="ai-action-icon" aria-hidden="true">
                        {ACTION_ICON[proposal.action.type] ?? '•'}
                      </span>
                      <div className="ai-action-text">
                        <strong>{proposal.summary}</strong>
                        {proposal.state.message ? (
                          <span className={proposal.state.status === 'failed' ? 'bud-bad' : 'bud-good'}>{proposal.state.message}</span>
                        ) : (
                          (proposal.problem || proposal.detail) && (
                            <span className={proposal.problem ? 'bud-warn' : 'muted'}>{proposal.problem ?? proposal.detail}</span>
                          )
                        )}
                      </div>
                      <div className="ai-action-buttons">
                        {proposal.state.status === 'applied' ? (
                          <span className="status-pill status-confirmed">Applied</span>
                        ) : proposal.state.status === 'dismissed' ? (
                          <span className="status-pill status-unreviewed">Dismissed</span>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="primary"
                              disabled={proposal.state.status === 'applying'}
                              onClick={() => void applyOne(messageIndex, proposalIndex)}
                            >
                              {proposal.state.status === 'applying' ? 'Applying…' : proposal.state.status === 'failed' ? 'Retry' : 'Apply'}
                            </button>
                            <button
                              type="button"
                              className="secondary"
                              disabled={proposal.state.status === 'applying'}
                              onClick={() => setProposalState(messageIndex, proposalIndex, { status: 'dismissed' })}
                            >
                              Dismiss
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {open.length > 1 && (
                    <button type="button" className="secondary ai-apply-all" onClick={() => void applyAll(messageIndex)}>
                      Apply all {open.length}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {busy && (
          <div className="ai-msg assistant">
            <div className="bubble assistant ai-typing" aria-label="Thinking">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
      </div>

      <form className="ai-input" onSubmit={onSubmit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask about spending, or say “set Dining budget to $250”"
          aria-label="Message the assistant"
          maxLength={2000}
          disabled={busy}
        />
        <button className="primary" disabled={busy || !draft.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
