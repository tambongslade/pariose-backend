import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as QRCode from 'qrcode';

export type LinkKind = 'abonnement' | 'evenement' | 'intention' | 'paroisse' | 'lecture' | 'communique' | 'celebration';

/**
 * Universal links shared by QR codes, the share sheet and notifications.
 *
 *   {APP_LINK_BASE_URL}/l/abonnement/{unitId}
 *   {APP_LINK_BASE_URL}/l/evenement/{activityId}
 *   {APP_LINK_BASE_URL}/l/intention/{unitId}?celebration={celebrationId}
 *   {APP_LINK_BASE_URL}/l/paroisse/{unitId}
 *   {APP_LINK_BASE_URL}/l/lecture/{YYYY-MM-DD}
 *   {APP_LINK_BASE_URL}/l/communique/{announcementId}
 *   {APP_LINK_BASE_URL}/l/celebration/{celebrationId}
 *
 * The mobile app registers {APP_LINK_BASE_URL}/l/* as Android App Links / iOS
 * Universal Links and also the custom scheme paroisseconnect://l/... .
 */
@Injectable()
export class LinksService {
  readonly baseUrl: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = (config.get<string>('APP_LINK_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  build(kind: LinkKind, id: string | number, query?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams(
      Object.entries(query ?? {})
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return `${this.baseUrl}/l/${kind}/${encodeURIComponent(String(id))}${qs ? `?${qs}` : ''}`;
  }

  async qr(url: string, format: 'png' | 'svg', size = 512) {
    if (format === 'svg') {
      return QRCode.toString(url, { type: 'svg', margin: 2, width: size, errorCorrectionLevel: 'M' });
    }
    return QRCode.toBuffer(url, { type: 'png', margin: 2, width: size, errorCorrectionLevel: 'M' });
  }

  async qrDataUrl(url: string, size = 512) {
    return QRCode.toDataURL(url, { margin: 2, width: size, errorCorrectionLevel: 'M' });
  }

  assetLinks() {
    const pkg = this.config.get<string>('ANDROID_PACKAGE_NAME') ?? 'com.paroisseconnect.app';
    const fingerprints = (this.config.get<string>('ANDROID_SHA256_FINGERPRINTS') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fingerprints },
      },
    ];
  }

  appleAppSiteAssociation() {
    const appId = this.config.get<string>('IOS_APP_ID') ?? 'TEAMID.com.paroisseconnect.app';
    return {
      applinks: {
        apps: [],
        details: [{ appIDs: [appId], appID: appId, paths: ['/l/*'], components: [{ '/': '/l/*' }] }],
      },
    };
  }
}
