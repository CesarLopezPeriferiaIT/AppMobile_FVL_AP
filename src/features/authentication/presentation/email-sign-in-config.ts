/**
 * Captcha hook of the email and code forms, skipped until a provider is chosen.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type CaptchaAction = 'request-code' | 'verify-code';

export type CaptchaChallenge = (action: CaptchaAction) => Promise<void>;

export const skipCaptcha: CaptchaChallenge = async () => undefined;

export const CAPTCHA_CHALLENGE: CaptchaChallenge = skipCaptcha;
