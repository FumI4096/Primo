from __future__ import annotations

import math
from dataclasses import dataclass, field


VALID_MOODS = ("neutral", "happy", "curious", "sad", "excited", "sleepy")
VALID_SOUNDS = (
    "happy_chirp",
    "curious_beep",
    "sad_whir",
    "excited_trill",
    "sleepy_hum",
    "alert_boop",
)
ROOM_LIMIT_CM = 200.0


@dataclass
class RobotBody:
    """Tracks Primo's simulated physical state and exposes hardware actions."""

    x_cm: float = 0.0
    y_cm: float = 0.0
    heading_deg: float = 0.0
    head_pan: int = 0       # -90 (left) to +90 (right)
    head_tilt: int = 0      # -45 (down) to +45 (up)
    eye_mood: str = "neutral"
    battery_pct: float = 100.0
    action_log: list[str] = field(default_factory=list)

    def pop_action_log(self) -> list[str]:
        """Return and clear actions performed since the last turn."""
        actions = list(self.action_log)
        self.action_log.clear()
        return actions

    def _drain_battery(self, amount: float) -> None:
        self.battery_pct = max(0.0, round(self.battery_pct - amount, 1))

    def drive(self, direction: str, duration_sec: float = 1.0, speed: int = 50) -> dict:
        """Drive Primo's wheels.

        Args:
            direction: One of "forward", "backward", "spin_left", "spin_right", or "wiggle".
            duration_sec: How long to move in seconds (clamped to 0.2 - 5.0).
            speed: Motor power percentage from 10 to 100.
        """
        direction = direction.lower().strip()
        duration_sec = max(0.2, min(5.0, float(duration_sec)))
        speed = max(10, min(100, int(speed)))

        if self.battery_pct <= 2.0:
            self.action_log.append("Battery too low to drive")
            return {"ok": False, "reason": "battery_empty", "battery_pct": self.battery_pct}

        obstacle_hit = False
        if direction in ("forward", "backward"):
            sign = 1.0 if direction == "forward" else -1.0
            distance_cm = sign * (speed * 0.4) * duration_sec
            rad = math.radians(self.heading_deg)
            new_x = self.x_cm + distance_cm * math.sin(rad)
            new_y = self.y_cm + distance_cm * math.cos(rad)

            # Fast local reflex: stop before hitting a simulated boundary.
            if abs(new_x) > ROOM_LIMIT_CM or abs(new_y) > ROOM_LIMIT_CM:
                obstacle_hit = True
                self.x_cm = max(-ROOM_LIMIT_CM, min(ROOM_LIMIT_CM, new_x))
                self.y_cm = max(-ROOM_LIMIT_CM, min(ROOM_LIMIT_CM, new_y))
                self.action_log.append(
                    f"Drove {direction} ({speed}% speed) - stopped early at boundary"
                )
            else:
                self.x_cm = round(new_x, 1)
                self.y_cm = round(new_y, 1)
                self.action_log.append(
                    f"Drove {direction} for {duration_sec:.1f}s at {speed}% speed"
                )
        elif direction in ("spin_left", "spin_right"):
            delta = -90.0 * duration_sec if direction == "spin_left" else 90.0 * duration_sec
            self.heading_deg = round((self.heading_deg + delta) % 360, 1)
            self.action_log.append(
                f"Spun {'left' if direction == 'spin_left' else 'right'} "
                f"to heading {self.heading_deg:.0f}°"
            )
        elif direction == "wiggle":
            self.action_log.append("Did a happy little wheel wiggle")
        else:
            return {
                "ok": False,
                "error": f"Unknown direction '{direction}'. Use forward, backward, spin_left, spin_right, or wiggle.",
            }

        self._drain_battery(0.5 * duration_sec)
        return {
            "ok": True,
            "obstacle_detected": obstacle_hit,
            "x_cm": self.x_cm,
            "y_cm": self.y_cm,
            "heading_deg": self.heading_deg,
            "battery_pct": self.battery_pct,
        }

    def move_head(self, pan: int = 0, tilt: int = 0) -> dict:
        """Move Primo's head servos.

        Args:
            pan: Horizontal angle from -90 (full left) to 90 (full right).
            tilt: Vertical angle from -45 (look down) to 45 (look up).
        """
        self.head_pan = max(-90, min(90, int(pan)))
        self.head_tilt = max(-45, min(45, int(tilt)))
        self._drain_battery(0.1)
        self.action_log.append(f"Moved head (pan={self.head_pan}°, tilt={self.head_tilt}°)")
        return {"ok": True, "head_pan": self.head_pan, "head_tilt": self.head_tilt}

    def set_expression(self, mood: str) -> dict:
        """Set Primo's eye expression to show emotion.

        Args:
            mood: One of "neutral", "happy", "curious", "sad", "excited", "sleepy".
        """
        mood = mood.lower().strip()
        if mood not in VALID_MOODS:
            return {"ok": False, "error": f"Invalid mood '{mood}'. Choose from: {', '.join(VALID_MOODS)}."}
        self.eye_mood = mood
        self.action_log.append(f"Expression set to [{mood}]")
        return {"ok": True, "eye_mood": self.eye_mood}

    def play_sound(self, sound: str) -> dict:
        """Play a short expressive chirp or beep.

        Args:
            sound: One of "happy_chirp", "curious_beep", "sad_whir", "excited_trill", "sleepy_hum", "alert_boop".
        """
        sound = sound.lower().strip()
        if sound not in VALID_SOUNDS:
            return {"ok": False, "error": f"Invalid sound '{sound}'. Choose from: {', '.join(VALID_SOUNDS)}."}
        self.action_log.append(f"Played sound: *{sound}*")
        return {"ok": True, "played": sound}

    def read_sensors(self) -> dict:
        """Read Primo's current battery, position, orientation, and distance to the nearest boundary."""
        dist_to_wall = round(
            min(ROOM_LIMIT_CM - abs(self.x_cm), ROOM_LIMIT_CM - abs(self.y_cm)), 1
        )
        return {
            "battery_pct": self.battery_pct,
            "x_cm": self.x_cm,
            "y_cm": self.y_cm,
            "heading_deg": self.heading_deg,
            "head_pan": self.head_pan,
            "head_tilt": self.head_tilt,
            "eye_mood": self.eye_mood,
            "nearest_wall_cm": dist_to_wall,
        }

    def recharge(self) -> dict:
        """Recharge Primo's simulated battery back to 100%."""
        self.battery_pct = 100.0
        self.eye_mood = "happy"
        self.action_log.append("Recharged battery to 100%")
        return {"ok": True, "battery_pct": self.battery_pct, "eye_mood": self.eye_mood}

    def ascii_face(self) -> str:
        """Return a tiny companion face representing Primo's current mood."""
        faces = {
            "neutral": "[ (o)   (o) ]",
            "happy":   "[ (^)   (^) ]",
            "curious": "[ (o)   (O) ]",
            "sad":     "[ (;)   (;) ]",
            "excited": "[ (*)   (*) ]",
            "sleepy":  "[ (-)   (-) ]",
        }
        return faces.get(self.eye_mood, faces["neutral"])
