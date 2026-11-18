import { aEn, aPt } from './track-a';

export type Locale = 'en' | 'pt' | 'es' | 'fr' | 'de' | 'ar';
export const catalogs = {
  en: { ...aEn, 'auth.createAccount': 'Create your account', 'auth.verifyEmail': 'Check your email to verify your account.', 'auth.forgotPassword': 'Forgot password?', 'auth.resetSent': 'If an account exists, we sent reset instructions.' },
  pt: { ...aPt, 'auth.createAccount': 'Criar a tua conta', 'auth.verifyEmail': 'Verifica o teu email para confirmar a conta.', 'auth.forgotPassword': 'Esqueceste-te da palavra-passe?', 'auth.resetSent': 'Se existir uma conta, enviámos instruções de recuperação.' },
  es: { 'auth.createAccount': 'Crea tu cuenta', 'auth.verifyEmail': 'Revisa tu correo para verificar tu cuenta.', 'auth.forgotPassword': '¿Has olvidado la contraseña?', 'auth.resetSent': 'Si existe una cuenta, enviamos instrucciones de recuperación.' },
  fr: { 'auth.createAccount': 'Créer votre compte', 'auth.verifyEmail': 'Consultez votre email pour vérifier votre compte.', 'auth.forgotPassword': 'Mot de passe oublié ?', 'auth.resetSent': 'Si un compte existe, nous avons envoyé les instructions.' },
  de: { 'auth.createAccount': 'Konto erstellen', 'auth.verifyEmail': 'Prüfe deine E-Mail, um dein Konto zu bestätigen.', 'auth.forgotPassword': 'Passwort vergessen?', 'auth.resetSent': 'Falls ein Konto existiert, wurden Anweisungen gesendet.' },
  ar: { 'auth.createAccount': 'أنشئ حسابك', 'auth.verifyEmail': 'تحقق من بريدك الإلكتروني لتأكيد حسابك.', 'auth.forgotPassword': 'هل نسيت كلمة المرور؟', 'auth.resetSent': 'إذا كان الحساب موجودًا، أرسلنا تعليمات الاستعادة.' },
} as const;
export type TranslationKey = keyof typeof catalogs.en;
