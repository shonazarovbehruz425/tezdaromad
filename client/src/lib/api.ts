export function formatUzs(amount: number | string): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (Number.isNaN(num)) return "0 so'm";
  return `${num.toLocaleString('ru-RU')} so'm`;
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit & { tokenType?: 'user' | 'admin' } = {}
): Promise<T> {
  const { tokenType, headers, ...rest } = options;
  const token =
    tokenType === 'admin'
      ? localStorage.getItem('mlm_admin_token')
      : tokenType === 'user'
      ? localStorage.getItem('mlm_user_token')
      : null;

  const res = await fetch(url, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Xatolik (${res.status})`);
  }
  return data as T;
}
