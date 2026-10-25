type PlaidSuccessMeta = {
  institution?: { name?: string | null; institution_id?: string | null } | null;
};

type PlaidHandler = {
  open: () => void;
  destroy: () => void;
};

type PlaidFactory = {
  create: (config: {
    token: string;
    onSuccess: (publicToken: string, metadata: PlaidSuccessMeta) => void;
    onExit: (error: { display_message?: string | null } | null) => void;
  }) => PlaidHandler;
};

declare global {
  interface Window {
    Plaid?: PlaidFactory;
  }
}

function loadPlaidScript(): Promise<PlaidFactory> {
  if (window.Plaid) return Promise.resolve(window.Plaid);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-plaid-link="true"]');
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.Plaid) resolve(window.Plaid);
        else reject(new Error('Plaid Link failed to load'));
      });
      existing.addEventListener('error', () => reject(new Error('Plaid Link failed to load')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
    script.async = true;
    script.dataset.plaidLink = 'true';
    script.onload = () => {
      if (window.Plaid) resolve(window.Plaid);
      else reject(new Error('Plaid Link failed to load'));
    };
    script.onerror = () => reject(new Error('Plaid Link failed to load'));
    document.head.appendChild(script);
  });
}

export function openPlaidLink(linkToken: string): Promise<{
  publicToken: string;
  institution?: { name?: string; institutionId?: string };
} | null> {
  return loadPlaidScript().then(
    (Plaid) =>
      new Promise((resolve, reject) => {
        const handler = Plaid.create({
          token: linkToken,
          onSuccess: (publicToken, metadata) => {
            handler.destroy();
            resolve({
              publicToken,
              institution: metadata.institution
                ? {
                    name: metadata.institution.name ?? undefined,
                    institutionId: metadata.institution.institution_id ?? undefined,
                  }
                : undefined,
            });
          },
          onExit: (error) => {
            handler.destroy();
            if (error?.display_message) reject(new Error(error.display_message));
            else resolve(null);
          },
        });
        handler.open();
      }),
  );
}
