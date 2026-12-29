# CI signs in with OIDC

Publishing to npm and uploading to CodSpeed use short-lived OIDC tokens instead of stored secrets, so there is no long-lived token to leak or rotate. This is why both workflows need `id-token: write`, and why publishing sets `NODE_AUTH_TOKEN` to an empty string, which turns token sign-in off.
