import { router, type Href } from 'expo-router';

/**
 * router.back() is a silent no-op when this screen is the first entry in the
 * navigator's stack — happens on web after a refresh, or from a deep link.
 * Fall back to replacing into a known screen so a successful action always
 * leaves the form.
 */
export function goBack(fallback: Href = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
