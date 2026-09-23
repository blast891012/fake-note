import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronRight } from './Icons';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  destructive?: boolean;
  checked?: boolean;
  disabled?: boolean;
  /** Secondary text under the label (e.g. the current sort order). */
  detail?: string;
  submenu?: MenuItem[][];
  onSelect?: () => void;
}

export interface DialogField {
  placeholder: string;
  type?: 'text' | 'password';
  value?: string;
  optional?: boolean;
}

export interface DialogButton {
  label: string;
  style?: 'default' | 'cancel' | 'destructive';
  /** Disable the button while any field is empty. */
  requiresInput?: boolean;
}

export interface DialogOptions {
  title: string;
  message?: string;
  fields?: DialogField[];
  buttons: DialogButton[];
}

export interface DialogResult {
  index: number;
  values: string[];
}

export interface SheetOptions {
  title?: string;
  actions: { label: string; destructive?: boolean }[];
}

interface OverlayApi {
  menu: (anchor: HTMLElement, sections: MenuItem[][]) => void;
  dialog: (opts: DialogOptions) => Promise<DialogResult>;
  sheet: (opts: SheetOptions) => Promise<number>;
  toast: (text: string) => void;
}

const OverlayContext = createContext<OverlayApi | null>(null);

export function useOverlay(): OverlayApi {
  const ctx = useContext(OverlayContext);
  if (!ctx) throw new Error('useOverlay outside OverlayProvider');
  return ctx;
}

interface MenuState {
  rect: DOMRect;
  sections: MenuItem[][];
  stack: MenuItem[][][];
}

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [menuClosing, setMenuClosing] = useState(false);
  const [dialog, setDialog] = useState<(DialogOptions & { resolve: (r: DialogResult) => void }) | null>(null);
  const [sheet, setSheet] = useState<(SheetOptions & { resolve: (i: number) => void }) | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  const api = useRef<OverlayApi>({
    menu: (anchor, sections) => {
      setMenuClosing(false);
      setMenu({ rect: anchor.getBoundingClientRect(), sections, stack: [] });
    },
    dialog: (opts) => new Promise((resolve) => setDialog({ ...opts, resolve })),
    sheet: (opts) => new Promise((resolve) => setSheet({ ...opts, resolve })),
    toast: (text) => {
      setToastText(text);
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToastText(null), 1800);
    },
  }).current;

  const closeMenu = useCallback(() => {
    setMenuClosing(true);
    window.setTimeout(() => {
      setMenu(null);
      setMenuClosing(false);
    }, 160);
  }, []);

  return (
    <OverlayContext.Provider value={api}>
      {children}
      {menu && <Menu state={menu} setState={setMenu} closing={menuClosing} onClose={closeMenu} />}
      {dialog && (
        <Dialog
          opts={dialog}
          onDone={(r) => {
            setDialog(null);
            dialog.resolve(r);
          }}
        />
      )}
      {sheet && (
        <Sheet
          opts={sheet}
          onDone={(i) => {
            setSheet(null);
            sheet.resolve(i);
          }}
        />
      )}
      {toastText && <div className="toast">{toastText}</div>}
    </OverlayContext.Provider>
  );
}

function Menu({
  state,
  setState,
  closing,
  onClose,
}: {
  state: MenuState;
  setState: (s: MenuState) => void;
  closing: boolean;
  onClose: () => void;
}) {
  const { rect } = state;
  const vw = window.innerWidth;
  const alignRight = rect.left + rect.width / 2 > vw / 2;
  const style: React.CSSProperties = {
    top: rect.bottom + 8,
    ...(alignRight ? { right: Math.max(12, vw - rect.right) } : { left: Math.max(12, rect.left) }),
    transformOrigin: alignRight ? 'top right' : 'top left',
  };
  if (rect.top > window.innerHeight / 2) {
    delete style.top;
    style.bottom = window.innerHeight - rect.top + 8;
    style.transformOrigin = alignRight ? 'bottom right' : 'bottom left';
  }

  return (
    <div className="menu-backdrop" onPointerDown={onClose}>
      <div className={`menu ${closing ? 'closing' : ''}`} style={style} onPointerDown={(e) => e.stopPropagation()}>
        {state.stack.length > 0 && (
          <button
            className="menu-item menu-back"
            onClick={() => setState({ ...state, sections: state.stack[state.stack.length - 1], stack: state.stack.slice(0, -1) })}
          >
            <span className="menu-label">Back</span>
          </button>
        )}
        {state.sections.map((section, si) => (
          <div className="menu-section" key={si}>
            {section.map((item, ii) => (
              <button
                key={ii}
                className={`menu-item ${item.destructive ? 'destructive' : ''}`}
                disabled={item.disabled}
                onClick={() => {
                  if (item.submenu) {
                    setState({ ...state, sections: item.submenu, stack: [...state.stack, state.sections] });
                    return;
                  }
                  onClose();
                  item.onSelect?.();
                }}
              >
                <span className="menu-check">{item.checked && <Check size={16} />}</span>
                <span className="menu-text">
                  <span className="menu-label">{item.label}</span>
                  {item.detail && <span className="menu-detail">{item.detail}</span>}
                </span>
                <span className="menu-icon">{item.submenu ? <ChevronRight size={16} /> : item.icon}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Dialog({ opts, onDone }: { opts: DialogOptions; onDone: (r: DialogResult) => void }) {
  const [values, setValues] = useState<string[]>(() => (opts.fields ?? []).map((f) => f.value ?? ''));
  const firstInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    firstInput.current?.focus();
    firstInput.current?.select();
  }, []);
  const hasEmpty = values.some((v, i) => !v.trim() && !opts.fields?.[i]?.optional);
  const defaultIndex = opts.buttons.findIndex((b) => b.style !== 'cancel');
  const submit = (index: number) => onDone({ index, values });

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alertdialog">
        <div className="dialog-body">
          <div className="dialog-title">{opts.title}</div>
          {opts.message && <div className="dialog-message">{opts.message}</div>}
          {opts.fields && (
            <div className="dialog-fields">
              {opts.fields.map((f, i) => (
                <input
                  key={i}
                  ref={i === 0 ? firstInput : undefined}
                  type={f.type ?? 'text'}
                  placeholder={f.placeholder}
                  value={values[i]}
                  autoComplete="off"
                  onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && defaultIndex >= 0) {
                      if (opts.buttons[defaultIndex].requiresInput && hasEmpty) return;
                      submit(defaultIndex);
                    }
                  }}
                />
              ))}
            </div>
          )}
        </div>
        <div className={`dialog-buttons ${opts.buttons.length > 2 ? 'vertical' : ''}`}>
          {opts.buttons.map((b, i) => (
            <button
              key={i}
              className={`dialog-button ${b.style ?? 'default'}`}
              disabled={b.requiresInput && hasEmpty}
              onClick={() => submit(i)}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Sheet({ opts, onDone }: { opts: SheetOptions; onDone: (i: number) => void }) {
  return (
    <div className="sheet-backdrop" onClick={() => onDone(-1)}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-group">
          {opts.title && <div className="sheet-title">{opts.title}</div>}
          {opts.actions.map((a, i) => (
            <button key={i} className={`sheet-button ${a.destructive ? 'destructive' : ''}`} onClick={() => onDone(i)}>
              {a.label}
            </button>
          ))}
        </div>
        <div className="sheet-group">
          <button className="sheet-button cancel" onClick={() => onDone(-1)}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
