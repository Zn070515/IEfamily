import { UnauthorizedException } from '@nestjs/common';
import { config } from '../../../platform/config';

export async function exchangeCode(code: string): Promise<string> {
  if (!config.wechatAppSecret) {
    throw new UnauthorizedException('wechat login is not configured');
  }

  const url =
    'https://api.weixin.qq.com/sns/jscode2session' +
    `?appid=${encodeURIComponent(config.wechatAppId)}` +
    `&secret=${encodeURIComponent(config.wechatAppSecret)}` +
    `&js_code=${encodeURIComponent(code)}` +
    '&grant_type=authorization_code';

  let res: Response;
  try {
    // A hung WeChat API must not pin an API worker forever.
    res = await fetch(url, { signal: AbortSignal.timeout(config.wechatTimeoutMs) });
  } catch {
    throw new UnauthorizedException('wechat login timed out');
  }
  const data: any = await res.json();
  if (!data || !data.openid) {
    throw new UnauthorizedException(`wechat login failed: ${data?.errmsg || 'no openid'}`);
  }
  return data.openid as string;
}
