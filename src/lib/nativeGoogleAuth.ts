import { GoogleAuthProvider, signInWithCredential, type UserCredential } from 'firebase/auth';
import { auth } from './firebase';

interface NativeGoogleAuthPlugin {
  signInWithGoogle: (options?: {
    skipNativeAuth?: boolean;
    scopes?: string[];
  }) => Promise<{
    credential?: {
      idToken?: string;
      accessToken?: string;
    } | null;
  }>;
  signOut: () => Promise<void>;
}

function getNativeAuthPlugin(): NativeGoogleAuthPlugin | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        FirebaseAuthentication?: NativeGoogleAuthPlugin;
      };
    };
  };
  if (!win.Capacitor?.isNativePlatform?.()) return null;
  return win.Capacitor.Plugins?.FirebaseAuthentication ?? null;
}

export function hasNativeGooglePicker(): boolean {
  return getNativeAuthPlugin() !== null;
}

/**
 * Triggers Android's native Google Account Picker bottom sheet directly inside the app
 * (no Chrome browser, no firebaseapp.com redirect) and signs into Firebase JS SDK via ID token.
 */
export async function signInWithNativeGooglePicker(): Promise<UserCredential> {
  const plugin = getNativeAuthPlugin();
  if (!plugin) {
    const err = new Error('NATIVE_GOOGLE_PLUGIN_MISSING') as Error & { code?: string };
    err.code = 'native/plugin-missing';
    throw err;
  }

  const result = await plugin.signInWithGoogle({
    skipNativeAuth: true,
    scopes: ['email', 'profile'],
  });

  const idToken = result?.credential?.idToken;
  if (!idToken) {
    const err = new Error('لم يتم استلام رمز التحقق من حساب Google المختار.') as Error & {
      code?: string;
    };
    err.code = 'native/no-id-token';
    throw err;
  }

  const credential = GoogleAuthProvider.credential(idToken);
  return signInWithCredential(auth, credential);
}

/** Signs out of the native Android Google session so the account picker lets users switch Gmail accounts cleanly. */
export async function signOutNativeGoogleIfNeeded(): Promise<void> {
  const plugin = getNativeAuthPlugin();
  if (!plugin) return;
  try {
    await plugin.signOut();
  } catch {
    // Ignore native sign-out cleanup errors
  }
}
