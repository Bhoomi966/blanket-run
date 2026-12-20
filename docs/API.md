# Volunteer assistant (Amazon Bedrock)

The volunteer dashboard can call a separate, read-only assistant endpoint. Deploy
`backend/functions/volunteerAssistant/index.mjs` as a Node.js Lambda and expose
it as `POST /assistant` through the same API Gateway base URL used by the client,
or configure its full URL in `VITE_AI_ASSISTANT_URL` (otherwise the client uses
`VITE_API_BASE_URL/assistant` when an API base URL is configured). The browser
never receives AWS credentials; the Lambda execution role needs
`bedrock:InvokeModel` permission for the selected Bedrock model.

Configure the Lambda with:

- `BEDROCK_MODEL_ID`: an Amazon Bedrock model available in the Lambda's AWS region.
- `ALLOWED_ORIGIN`: the deployed client origin. It defaults to `*` to match the
  existing API handlers; set it to the client origin in production.

Configure API Gateway authorization and throttling for the endpoint using the
same access policy as the rest of the deployed API. CORS is not authentication.
Scope the Lambda role's `bedrock:InvokeModel` resource to the configured model.

The request contains `message`, a short `history`, and dashboard context
(available bundles, shelter need, active delivery status/countdown, and alerts).
The UI deliberately excludes verification PINs. Messages are limited to 1,000
characters, context to 12 KB, and history to the last eight entries. The endpoint
only generates guidance; claiming bundles, verifying PINs, and changing shelter
requirements remain separate dashboard actions.

When `VITE_AI_ASSISTANT_URL` is unset, the widget still answers common workflow
questions and gives context-based bundle suggestions locally. It does not claim
to provide AI-generated responses in that mode.
