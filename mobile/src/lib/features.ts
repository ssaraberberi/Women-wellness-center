/**
 * SPA is switched off in the app for now: every SPA screen, tab, tile and line
 * is hidden behind this flag. The code and the API stay as they are — set it
 * back to true to bring SPA back.
 */
export const SPA_ENABLED = false;

/**
 * Sign in with Apple is removed for now: the App Store provisioning profile
 * does not carry the capability. To bring it back: enable it for the app id in
 * Apple Developer, then restore the sign-in button, "ios.usesAppleSignIn" and
 * the expo-apple-authentication package from git (commit before this note).
 */
export const APPLE_SIGN_IN = false;
