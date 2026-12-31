interface Turnstile {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

/** Loads the bot check. Called when a visitor first reaches for the button, not on page load. */
export function loadTurnstile(siteKey: string): Promise<Turnstile> | null {
  if (!siteKey) return null;
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      loading = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(script as Node);
  });
  return loading;
}

let widget: string | null = null;
let settle: { resolve(token: string): void; reject(error: Error): void } | null = null;

export async function getToken(siteKey: string, element: HTMLElement): Promise<string> {
  const turnstile = await loadTurnstile(siteKey);
  if (!turnstile) return "dev"; // Accepted only where no site key is set.
  return new Promise((resolve, reject) => {
    settle = { resolve, reject };
    if (widget === null) {
      widget = turnstile.render(element, {
        sitekey: siteKey,
        action: "hold",
        theme: "dark",
        execution: "execute",
        appearance: "interaction-only",
        callback: (token: string) => settle?.resolve(token),
        "error-callback": () => settle?.reject(new Error("turnstile")),
      });
    } else {
      turnstile.reset(widget);
    }
    turnstile.execute(widget);
  });
}
