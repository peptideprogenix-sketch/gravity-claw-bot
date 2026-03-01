---
description: Deploy Gravity Claw to Railway
---

1. Make sure to pause the live Railway bot to prevent duplicate Telegram polling conflicts: `railway down`
// turbo
2. Type-check the project to ensure no immediate TS errors: `npx tsc --noEmit`
// turbo
3. Deploy to Railway and detach to let the cloud build run: `railway up --detach`
// turbo
4. Wait 60 seconds (or watch the build), then check logs to verify success: `railway logs --lines 40`
