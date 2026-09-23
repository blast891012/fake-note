import { useRef, useState, type ReactNode } from 'react';
import { Close, Mic, Search } from './Icons';
import { GlassButton } from './Chrome';
import { startDictation, speechSupported } from '../lib/speech';

interface Props {
  query: string;
  setQuery: (q: string) => void;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export default function SearchBar({ query, setQuery, leading, trailing }: Props) {
  const [focused, setFocused] = useState(false);
  const [listening, setListening] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const searching = focused || !!query;

  const dictate = () => {
    if (listening) {
      stop.current?.();
      return;
    }
    if (!speechSupported()) {
      input.current?.focus();
      return;
    }
    stop.current = startDictation(
      (t) => setQuery(t),
      () => setListening(false),
    );
    setListening(!!stop.current);
  };

  const cancel = () => {
    setQuery('');
    input.current?.blur();
    setFocused(false);
  };

  return (
    <div className="bottom-bar">
      {!searching && leading}
      <label className="glass search-pill">
        <Search size={21} className="search-icon" />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <button
          className={`search-mic ${listening ? 'listening' : ''}`}
          aria-label="Dictate"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            dictate();
          }}
        >
          <Mic size={22} />
        </button>
      </label>
      {searching ? (
        <GlassButton label="Cancel search" className="bar-circle" onClick={cancel}>
          <Close size={20} />
        </GlassButton>
      ) : (
        trailing
      )}
    </div>
  );
}
