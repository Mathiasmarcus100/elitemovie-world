import crypto from 'crypto';

const MARZPAY_API_URL = process.env.MARZPAY_API_URL || 'https://wallet.wearemarz.com/api/v1';
const MARZPAY_API_KEY = process.env.MARZPAY_API_KEY || '';
const MARZPAY_API_SECRET = process.env.MARZPAY_API_SECRET || '';
const MARZPAY_BASIC_AUTH = process.env.MARZPAY_BASIC_AUTH || '';
const MARZPAY_WEBHOOK_SECRET = process.env.MARZPAY_WEBHOOK_SECRET || MARZPAY_API_SECRET || '';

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

export class MarzPayClient {
  static getAuthHeader(): string {
    if (MARZPAY_BASIC_AUTH) {
      return `Basic ${MARZPAY_BASIC_AUTH}`;
    }
    if (MARZPAY_API_KEY && MARZPAY_API_SECRET) {
      const token = Buffer.from(`${MARZPAY_API_KEY}:${MARZPAY_API_SECRET}`).toString('base64');
      return `Basic ${token}`;
    }
    return `Bearer ${MARZPAY_API_KEY}`;
  }

  static isConfigured(): boolean {
    return Boolean(MARZPAY_BASIC_AUTH || (MARZPAY_API_KEY && MARZPAY_API_SECRET) || MARZPAY_API_KEY);
  }

  static formatPhoneNumber(phoneNumber: string, country: 'UG' | 'KE' = 'UG'): string {
    const clean = phoneNumber.replace(/[^0-9+]/g, '');
    if (clean.startsWith('+')) return clean;

    if (country === 'UG') {
      if (clean.startsWith('256')) return `+${clean}`;
      if (clean.startsWith('0')) return `+256${clean.substring(1)}`;
      if (clean.startsWith('7')) return `+256${clean}`;
    } else if (country === 'KE') {
      if (clean.startsWith('254')) return `+${clean}`;
      if (clean.startsWith('0')) return `+254${clean.substring(1)}`;
      if (clean.startsWith('7') || clean.startsWith('1')) return `+254${clean}`;
    }

    return clean.startsWith('+') ? clean : `+${clean}`;
  }

  static async collectMoney(params: {
    amount: number;
    phoneNumber: string;
    country?: 'UG' | 'KE';
    currency?: 'UGX' | 'KES';
    description: string;
    reference?: string;
    callbackUrl: string;
    metadata?: Record<string, string | number>;
  }): Promise<{ reference: string; response: MarzPayCollectResponse }> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const country = params.country || 'UG';
    const currency = params.currency || 'UGX';
    const formattedPhone = this.formatPhoneNumber(params.phoneNumber, country);
    const reference = params.reference || crypto.randomUUID();

    const payload = {
      amount: Math.round(params.amount),
      phone_number: formattedPhone,
      country,
      currency,
      method: 'mobile_money',
      description: params.description,
      reference,
      callback_url: params.callbackUrl,
      metadata: params.metadata || {},
    };

    const endpoint = `${MARZPAY_API_URL.replace(/\/+$/, '')}/collect-money`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as MarzPayCollectResponse;
    if (!res.ok) {
      throw new Error(data.message || `Payment gateway error (${res.status})`);
    }

    return { reference, response: data };
  }

  static async checkTransaction(reference: string): Promise<MarzPayCollectResponse> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const endpoint = `${MARZPAY_API_URL.replace(/\/+$/, '')}/collect-money/${encodeURIComponent(reference)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: this.getAuthHeader(),
        Accept: 'application/json',
      },
    });

    const data = (await res.json()) as MarzPayCollectResponse;
    if (!res.ok) {
      throw new Error(data.message || `Verification error (${res.status})`);
    }
    return data;
  }

  static verifyWebhook(
    signatureHeader: string | null | undefined,
    rawBody: string,
    secret = MARZPAY_WEBHOOK_SECRET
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
