// Embeddable Chat & Live Widget Router
// Allows cross-origin `<script>` & `<iframe>` embeds while preserving validation & rate limits.

import express from "express";
import cors from "cors";
import { messageLimiter } from "../../shared/middleware/rateLimiter.js";
import { validateWidgetSendMessage } from "../../shared/middleware/validator.js";
import {
  getChannelFeed,
  sendMessage,
  serveSdkScript,
} from "./widget.controller.js";

const router = express.Router();

// Embeddable widget endpoints intentionally permit cross-origin host sites
router.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Accept"],
  })
);

router.get("/sdk.js", serveSdkScript);
router.get("/channels/:widgetKey", getChannelFeed);
router.post(
  "/channels/:widgetKey/messages",
  messageLimiter,
  validateWidgetSendMessage,
  sendMessage
);

export default router;
