# Vibex Plugin Catalog Signing Keys

`catalog.v1.json` and `advisories.v1.json` published to the `dist` branch are signed with Ed25519.
Each `.sig` file contains the standard base64-encoded 64-byte raw Ed25519 signature computed over the exact UTF-8 byte sequence of the corresponding JSON file.

## Active Signing Public Key (`v1`)

- **Algorithm**: Ed25519
- **Raw 32-byte Public Key (Base64)**: `dR7/K/FpJ1bx8R4yNQ+N9al4CiceN4oBWbsjgwVuycc=`
- **Raw 32-byte Public Key (Hex)**: `751eff2bf1692756f1f11e32350f8df5a9780a271e378a0159bb2383056ec9c7`

The matching private key is stored exclusively inside this repository's GitHub Actions Secrets (`VIBEX_CATALOG_SIGNING_KEY`) and is never committed to git.
