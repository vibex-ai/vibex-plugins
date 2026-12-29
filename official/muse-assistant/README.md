# Muse

Connect your [Muse](https://muse.ai) cloud assistant into Vibex Bot Space with full thread management, image and file sync, outbound egress approvals inside **Needs you**, and VM sleep-aware background polling.

## What you can do

- **Create & switch threads**: Sync your primary Muse conversation and spin up new cloud threads directly from Bot Space.
- **Images & file attachments**: Send images to Muse and download remote files safely inside an isolated per-account directory.
- **Egress approvals in Needs you**: Review and allow/deny Muse's external network requests (`Allow once`, `Always allow`, `Deny`) right inside Vibex.
- **Sleep-aware polling**: Automatically checks whether your Muse VM is asleep before polling so idle background checks never wake your cloud VM unnecessarily.

## Prerequisites & Getting started

1. Install the `mused` companion CLI and sign in once via `mused login` (if `mused` is not on your `PATH`, set `musedPath` in **Settings → Plugins → Muse → Configure**).
2. Install **Muse** from **Settings → Plugins → Discover**.
3. Open **Bot Space**, click **`+` → Connect Cloud Assistant**, select **Muse**, and click **Connect Muse**.

> **Security**: The connector subprocess runs strictly inside an isolated `<vibex_home>/cloud-assistants/<account_id>/` directory with zero access to your local project workspaces, Git repositories, or model credentials.
