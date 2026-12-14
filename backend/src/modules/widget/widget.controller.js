// Embeddable Widget HTTP Controller (Thin adapter delegating to widget.service.js)

import { HTTP_STATUS } from "../../config/constants.js";
import * as widgetService from "./widget.service.js";

/** Handles GET /api/widget/sdk.js (Cross-Origin-Resource-Policy: cross-origin). */
export const serveSdkScript = (req, res) => {
  widgetService.incrementSdkLoads();
  const appUrl =
    (typeof req.query?.appUrl === "string" && req.query.appUrl.trim()) ||
    process.env.FRONTEND_URL ||
    "http://localhost:5173";

  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.send(widgetService.renderWidgetSdkScript(appUrl));
};

/** Handles GET /api/widget/channels/:widgetKey. */
export const getChannelFeed = async (req, res, next) => {
  try {
    const result = await widgetService.getWidgetChannelFeed(req.params.widgetKey);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/** Handles POST /api/widget/channels/:widgetKey/messages. */
export const sendMessage = async (req, res, next) => {
  try {
    const io = req.app.get("io");
    const message = await widgetService.postWidgetMessage({
      widgetKey: req.params.widgetKey,
      guestName: req.body.guestName,
      content: req.body.content,
      clientMessageId: req.body.clientMessageId,
      io,
    });
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    return res.status(HTTP_STATUS.CREATED).json({ success: true, message });
  } catch (error) {
    next(error);
  }
};
