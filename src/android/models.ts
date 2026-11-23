// Android version of src/ai/models.ts. The page loads no web Firebase SDK inside the app: model names come from
// Remote Config in the Kotlin app (BandAi.kt). The page's own switches only gate work that doesn't run on Android
// (warming Chrome's built-in model, web Performance traces), so they keep their defaults here.
import type * as Web from "../ai/models.ts";

type FeatureKey = keyof typeof Web.FEATURE_DEFAULTS;

export async function featureOn(_key: FeatureKey): Promise<boolean> {
  return true;
}

// Same signature as the web module (checked by the type checker).
const _same: typeof Web.featureOn = featureOn;
void _same;
