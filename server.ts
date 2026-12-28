import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import extractGarmentHandler from "./api/closet/extract-garment.ts";
import lookupProductHandler from "./api/closet/lookup-product.ts";
import discoverRecommendHandler from "./api/discover/recommend.ts";
import generateOutfitHandler from "./api/outfit/generate.ts";
import feedbackOutfitHandler from "./api/outfit/feedback.ts";
import stylePreviewHandler from "./api/outfit/style-preview.ts";
import generateTripHandler from "./api/trip/generate.ts";
import driveTokenHandler from "./api/drive-token.ts";
import ownerLoginHandler from "./api/owner-login.ts";
import ownerLogoutHandler from "./api/owner-logout.ts";
import ownerStatusHandler from "./api/owner-status.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  // Mount standalone /api handlers (also deployed directly as Vercel Serverless Functions)
  app.all("/api/closet/extract-garment", (req: Request, res: Response) => {
    void extractGarmentHandler(req, res);
  });
  app.all("/api/closet/lookup-product", (req: Request, res: Response) => {
    void lookupProductHandler(req, res);
  });
  app.all("/api/outfit/generate", (req: Request, res: Response) => {
    void generateOutfitHandler(req, res);
  });
  app.all("/api/outfit/feedback", (req: Request, res: Response) => {
    void feedbackOutfitHandler(req, res);
  });
  app.all("/api/outfit/style-preview", (req: Request, res: Response) => {
    void stylePreviewHandler(req, res);
  });
  app.all("/api/discover/recommend", (req: Request, res: Response) => {
    void discoverRecommendHandler(req, res);
  });
  app.all("/api/trip/generate", (req: Request, res: Response) => {
    void generateTripHandler(req, res);
  });
  app.all("/api/drive-token", (req: Request, res: Response) => {
    void driveTokenHandler(req, res);
  });
  app.all("/api/owner-login", (req: Request, res: Response) => {
    void ownerLoginHandler(req, res);
  });
  app.all("/api/owner-status", (req: Request, res: Response) => {
    void ownerStatusHandler(req, res);
  });
  app.all("/api/owner-logout", (req: Request, res: Response) => {
    void ownerLogoutHandler(req, res);
  });
  app.all("/api/*", (_req: Request, res: Response) => {
    res.status(404).json({ error: "API route not found." });
  });

  if (!IS_PROD) {
    // Ensure Vite middleware does not spin up an unreachable HMR WebSocket on port 24678
    if (process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = "true";
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === "true" ? null : {},
      },
      appType: "spa",
    });

    // Prevent @vite/client from opening an unreachable HMR WebSocket or throwing on hot.send when HMR is disabled
    app.get("/@vite/client", async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) return next();
        const patched = result.code
          .replace(
            "transport.connect(createHMRHandler(handleMessage));",
            "/* HMR WebSocket disabled */"
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            "else return;"
          );
        res.setHeader("Content-Type", "application/javascript");
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build output not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Virtual Closet running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
