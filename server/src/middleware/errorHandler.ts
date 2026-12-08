import type { NextFunction, Request, Response } from "express";

const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error("Error handler caught:", err);
  res.status(500).json({ error: "Internal server error" });
};

export default errorHandler;
