import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const VALID_PLACES = ["HOME", "SATSANG_HALL"];

router.use(requireAuth);

// Currently active (punched-in) session, if any.
router.get("/status", async (req, res) => {
  const active = await prisma.sevaSession.findFirst({
    where: { userId: req.userId, punchOutTime: null },
    orderBy: { punchInTime: "desc" },
  });
  res.json({ active });
});

router.post("/punch-in", async (req, res) => {
  const { sevaPlace } = req.body;

  if (!VALID_PLACES.includes(sevaPlace)) {
    return res.status(400).json({ error: "sevaPlace must be HOME or SATSANG_HALL" });
  }

  const alreadyActive = await prisma.sevaSession.findFirst({
    where: { userId: req.userId, punchOutTime: null },
  });
  if (alreadyActive) {
    return res.status(409).json({ error: "Already punched in. Punch out first." });
  }

  const session = await prisma.sevaSession.create({
    data: { userId: req.userId, sevaPlace },
  });
  res.status(201).json({ session });
});

router.post("/punch-out", async (req, res) => {
  const active = await prisma.sevaSession.findFirst({
    where: { userId: req.userId, punchOutTime: null },
    orderBy: { punchInTime: "desc" },
  });

  if (!active) {
    return res.status(409).json({ error: "No active punch-in found." });
  }

  const punchOutTime = new Date();
  const durationMins = Math.max(
    0,
    Math.round((punchOutTime.getTime() - active.punchInTime.getTime()) / 60000)
  );

  const session = await prisma.sevaSession.update({
    where: { id: active.id },
    data: { punchOutTime, durationMins },
  });
  res.json({ session });
});

router.get("/history", async (req, res) => {
  const sessions = await prisma.sevaSession.findMany({
    where: { userId: req.userId },
    orderBy: { punchInTime: "desc" },
    take: 100,
  });
  res.json({ sessions });
});

router.get("/summary", async (req, res) => {
  const sessions = await prisma.sevaSession.findMany({
    where: { userId: req.userId, punchOutTime: { not: null } },
  });

  const totalMins = sessions.reduce((sum, s) => sum + (s.durationMins || 0), 0);
  const homeMins = sessions
    .filter((s) => s.sevaPlace === "HOME")
    .reduce((sum, s) => sum + (s.durationMins || 0), 0);
  const hallMins = sessions
    .filter((s) => s.sevaPlace === "SATSANG_HALL")
    .reduce((sum, s) => sum + (s.durationMins || 0), 0);

  res.json({
    totalHours: +(totalMins / 60).toFixed(2),
    homeHours: +(homeMins / 60).toFixed(2),
    satsangHallHours: +(hallMins / 60).toFixed(2),
    sessionCount: sessions.length,
  });
});

export default router;
