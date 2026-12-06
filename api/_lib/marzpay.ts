import crypto from 'crypto';

const DEFAULT_MARZPAY_API_URL = 'https://wallet.wearemarz.com/api/v1';

function getMarzPayConfig() {
  const apiUrl = (process.env.MARZPAY_API_URL || DEFAULT_MARZPAY_API_URL).replace(/\/+$/, '');
  const apiKey = process.env.MARZPAY_API_KEY || '';
  const apiSecret = process.env.MARZPAY_API_SECRET || '';
  const basicAuth = process.env.MARZPAY_BASIC_AUTH || '';
  const webhookSecret = process.env.MARZPAY_WEBHOOK_SECRET || apiSecret || '';
  return { apiUrl, apiKey, apiSecret, basicAuth, webhookSecret };
}

export interface MarzPayCollectResponse {
  status: string;
  message?: string;
  data?: {
    reference?: string;
    uuid?: string;
    transaction_id?: string;
    status?: string;
    amount?: number;
    currency?: string;
    [key: string]: unknown;
  };
}

const COUNTRY_CALLING_CODES: Record<string, string> = {
  UG: '256',
  KE: '254',
  RW: '250',
  TZ: '255',
  CD: '243',
  ZM: '260',
  CM: '237',
  GH: '233',
  NG: '234',
  ZA: '27',
};

export class MarzPayClient {
  static getAuthHeader(): string {
    const { apiKey, apiSecret, basicAuth } = getMarzPayConfig();
    if (basicAuth) {
      return `Basic ${basicAuth}`;
    }
    if (apiKey && apiSecret) {
      const token = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
      return `Basic ${token}`;
    }
    return `Bearer ${apiKey}`;
  }

  static isConfigured(): boolean {
    const { apiKey, apiSecret, basicAuth } = getMarzPayConfig();
    return Boolean(basicAuth || (apiKey && apiSecret) || apiKey);
  }

  static formatPhoneNumber(phoneNumber: string, country = 'UG'): string {
    const clean = phoneNumber.replace(/[^0-9+]/g, '');
    if (clean.startsWith('+')) return clean;

    const code = COUNTRY_CALLING_CODES[country.toUpperCase()];
    if (code) {
      if (clean.startsWith(code)) return `+${clean}`;
      if (clean.startsWith('0')) return `+${code}${clean.substring(1)}`;
      return `+${code}${clean}`;
    }

    return `+${clean}`;
  }

  static async collectMoney(params: {
    amount: number;
    phoneNumber: string;
    country?: string;
    currency?: string;
    description: string;
    reference?: string;
    callbackUrl: string;
    metadata?: Record<string, string | number>;
  }): Promise<{ reference: string; response: MarzPayCollectResponse }> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const country = (params.country || 'UG').trim().toUpperCase();
    const formattedPhone = this.formatPhoneNumber(params.phoneNumber, country);
    const reference = params.reference || crypto.randomUUID();

    const payload: Record<string, unknown> = {
      amount: Math.round(params.amount),
      phone_number: formattedPhone,
      country,
      description: params.description,
      reference,
    };

    if (params.callbackUrl && /^https:\/\/(?!localhost|127\.0\.0\.1)/i.test(params.callbackUrl)) {
      payload.callback_url = params.callbackUrl;
    }

    if (params.metadata && Object.keys(params.metadata).length > 0) {
      payload.metadata = params.metadata;
    }

    const { apiUrl } = getMarzPayConfig();
    const endpoint = `${apiUrl}/collect-money`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: MarzPayCollectResponse & { errors?: Record<string, string[]>; error_code?: string };
    try {
      data = rawText ? JSON.parse(rawText) : { status: 'error' };
    } catch {
      throw new Error(`Payment gateway returned invalid response (${res.status})`);
    }

    if (!res.ok) {
      if (data.error_code === 'IP_WHITELIST_REQUIRED') {
        throw new Error(
          'MarzPay blocked this server IP (IP_WHITELIST_REQUIRED). Add the server IP or disable IP whitelist in MarzPay Dashboard > IP Whitelist.'
        );
      }
      const validationMsg = data.errors ? Object.values(data.errors).flat().join(' ') : '';
      throw new Error(validationMsg || data.message || `Payment gateway error (${res.status})`);
    }

    return { reference, response: data };
  }

  static async checkTransaction(reference: string): Promise<MarzPayCollectResponse> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const { apiUrl } = getMarzPayConfig();
    const endpoint = `${apiUrl}/collect-money/${encodeURIComponent(reference)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: this.getAuthHeader(),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: MarzPayCollectResponse;
    try {
      data = rawText ? JSON.parse(rawText) : { status: 'error' };
    } catch {
      throw new Error(`Verification returned invalid response (${res.status})`);
    }
    if (!res.ok) {
      throw new Error(data.message || `Verification error (${res.status})`);
    }
    return data;
  }

  static verifyWebhook(
    signatureHeader: string | null | undefined,
    rawBody: string,
    secret = getMarzPayConfig().webhookSecret
  ): boolean {
    if (!secret) return true;
    if (!signatureHeader) return false;
    try {
      const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const sig = signatureHeader.replace(/^sha256=/i, '').trim();
      return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
    } catch {
      return false;
    }
  }
}
