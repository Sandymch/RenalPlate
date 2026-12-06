#!/bin/sh
set -eu

root=${1:-/usr/share/nginx/html}
config=$(jq -cn '
  {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID
  }
  | if any(.[]; ((. // "") | test("\\S") | not))
    then error("Missing Firebase Web runtime variables in the deployment settings")
    elif .projectId != "renalplate-ff553"
    then error("The frontend release expects Firebase project renalplate-ff553")
    else .
    end
')
printf 'globalThis.__RENALPLATE_FIREBASE_CONFIG__ = %s;\n' "$config" > "$root/firebase-config.js"
