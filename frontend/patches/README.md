# Dependency patches

Install from `frontend/` with `npm ci`. The root postinstall runs
`patch-package --error-on-fail`; patch failures must fail installation.
`npm run test:dependency-security` exercises the installed dependencies and is
required by the web and mobile CI workflows.

## node-forge 1.4.4

The workspace pins node-forge 1.4.4, which fixes
[GHSA-w73w-hhm4-q25p](https://github.com/advisories/GHSA-w73w-hhm4-q25p).
The upstream DigestInfo validation replaces the former 1.4.3 backport for
[GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv).
The dependency security suite checks that malformed structures are rejected,
valid signatures are accepted, and Expo certificate signing still works.

## query-string 7.1.3

The existing patch keeps the native navigation decoder compatible with the
patched `decode-uri-component` dependency. Its regression tests remain in
`apps/mobile/scripts/query-string-security.test.cjs`.

The former `brace-expansion` CommonJS shim is no longer needed: each minimatch
version resolves its compatible patched dependency family. The dependency
security suite exercises brace patterns through every installed minimatch copy.
