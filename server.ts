import express from "express";
import dotenv from "dotenv";
import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Sandboxed Python Code Execution Endpoint for Module 10
  app.post("/api/python/run", async (req, res) => {
    const { code } = req.body ?? {};
    if (!code || typeof code !== "string") {
      return res.status(400).json({ error: "请提供有效的 Python 代码。" });
    }
    if (code.length > 30000) {
      return res.status(400).json({ error: "Python 代码长度超出限制（30KB）。" });
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agile-py-"));
    const scriptPath = path.join(tmpDir, "user_script.py");
    const wrapperPath = path.join(tmpDir, "runner.py");
    const chartJsonPath = path.join(tmpDir, "charts.json");
    const shimDir = path.resolve(__dirname, "server", "py_shims");

    const runnerPy = `import sys, os, traceback
shim_dir = ${JSON.stringify(shimDir)}
if shim_dir not in sys.path:
    sys.path.append(shim_dir)

os.environ["MPLBACKEND"] = "Agg"
os.environ["PY_CHART_OUT"] = ${JSON.stringify(chartJsonPath)}

script_path = ${JSON.stringify(scriptPath)}
with open(script_path, "r", encoding="utf-8") as f:
    src = f.read()

ns = {"__name__": "__main__", "__file__": script_path}
try:
    exec(compile(src, script_path, "exec"), ns)
except Exception:
    traceback.print_exc()
    sys.exit(1)
`;

    try {
      fs.writeFileSync(scriptPath, code, "utf-8");
      fs.writeFileSync(wrapperPath, runnerPy, "utf-8");

      const started = Date.now();
      const result = await new Promise<{
        stdout: string;
        stderr: string;
        exitCode: number;
      }>((resolve) => {
        execFile(
          "python3",
          [wrapperPath],
          {
            cwd: tmpDir,
            timeout: 6000,
            maxBuffer: 1024 * 1024,
            env: {
              PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
              PYTHONIOENCODING: "utf-8",
            },
          },
          (error, stdout, stderr) => {
            const exitCode =
              error && typeof (error as { code?: unknown }).code === "number"
                ? ((error as { code: number }).code)
                : error
                ? 1
                : 0;
            resolve({
              stdout: stdout || "",
              stderr: stderr || (error && !stderr ? error.message : ""),
              exitCode,
            });
          }
        );
      });

      const executionMs = Date.now() - started;
      let charts: unknown[] = [];
      if (fs.existsSync(chartJsonPath)) {
        try {
          charts = JSON.parse(fs.readFileSync(chartJsonPath, "utf-8"));
        } catch {
          charts = [];
        }
      }

      return res.json({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionMs,
        charts,
      });
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
