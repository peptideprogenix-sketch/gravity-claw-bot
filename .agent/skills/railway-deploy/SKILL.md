---
name: railway-deploy
description: Deploy the project to Railway securely following the Gravity Claw SOP.
---

# Railway Deploy Skill

This skill automates the `pause -> test -> deploy -> verify` cycle for Railway.

## Prerequisites
- Railway CLI is installed (`npm install -g @railway/cli`)
- The project is linked to Railway

## How to Deploy
When the user asks to "deploy" or "deploy to railway", run the `/deploy` workflow found at `.agent/workflows/deploy.md`.
