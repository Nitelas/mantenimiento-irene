"""Mantenimiento Irene: envía los avisos al móvil.

GitHub lo ejecuta solo cada 15 minutos (ver .github/workflows/avisos.yml). Cada vez:
  1) Si alguien ha apuntado una cita para el otro, le manda un aviso a esa persona.
  2) A partir de las 9:00 (hora de Madrid), una vez al día, manda a cada uno el resumen
     de lo que hay ese día: citas y exámenes de Irene.
"""
import datetime
import json
import os
from zoneinfo import ZoneInfo

import firebase_admin
from firebase_admin import credentials, firestore, messaging

TZ = ZoneInfo("Europe/Madrid")
HORA_RESUMEN = int(os.environ.get("HORA_RESUMEN") or 9)
APP_URL = (os.environ.get("APP_URL") or "").strip()
if APP_URL and not APP_URL.endswith("/"):
    APP_URL += "/"

firebase_admin.initialize_app(credentials.Certificate(json.loads(os.environ["FIREBASE_SERVICE_ACCOUNT"])))
db = firestore.client()
now = datetime.datetime.now(TZ)
today = now.strftime("%Y-%m-%d")


def describe(e):
    parts = [e.get("title") or "Cita"]
    if e.get("time"):
        parts.append(f"a las {e['time']}")
    if e.get("place"):
        parts.append(f"en {e['place']}")
    return " ".join(parts)


def members():
    out = {"Irene": [], "David": []}
    for d in db.collection("members").stream():
        who = (d.to_dict() or {}).get("who")
        if who in out:
            out[who].append(d.id)
    return out


def send(uids, title, body, section=""):
    entries = []
    for uid in uids:
        for t in db.collection("members").document(uid).collection("tokens").stream():
            entries.append((uid, t.id))
    if not entries:
        print(f"Sin móviles con avisos activados para {uids}")
        return
    webpush = messaging.WebpushConfig(
        notification=messaging.WebpushNotification(
            icon=APP_URL + "icons/icon-192.png" if APP_URL else None,
            badge=APP_URL + "icons/badge-96.png" if APP_URL else None,
            lang="es",
        ),
        fcm_options=messaging.WebpushFCMOptions(link=APP_URL + section) if APP_URL.startswith("https://") else None,
    )
    msg = messaging.MulticastMessage(
        tokens=[tok for _, tok in entries],
        notification=messaging.Notification(title=title, body=body),
        webpush=webpush,
    )
    res = messaging.send_each_for_multicast(msg)
    print(f"«{title}»: {res.success_count} enviados, {res.failure_count} fallidos")
    for (uid, tok), r in zip(entries, res.responses):
        if not r.success:
            print("  fallo:", r.exception)
            if isinstance(r.exception, (messaging.UnregisteredError, messaging.SenderIdMismatchError)):
                db.collection("members").document(uid).collection("tokens").document(tok).delete()


def nuevas_citas(people):
    for d in db.collection("events").where(filter=firestore.FieldFilter("notified", "==", False)).stream():
        e = d.to_dict() or {}
        who, by = e.get("who"), e.get("by")
        if who in people and by and by != who and (e.get("date") or "") >= today:
            fecha = datetime.date.fromisoformat(e["date"])
            dias = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
            meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
            cuando = f"{dias[fecha.weekday()]} {fecha.day} de {meses[fecha.month - 1]}"
            send(people[who], f"{by} te ha apuntado una cita", f"{describe(e)}, el {cuando}", "#agenda")
        d.reference.update({"notified": True})


def resumen(people):
    if not (HORA_RESUMEN <= now.hour < 22):
        return
    meta = db.collection("meta").document("resumen")
    snap = meta.get()
    if snap.exists and (snap.to_dict() or {}).get("date") == today:
        return
    meta.set({"date": today})

    events = sorted(
        (d.to_dict() for d in db.collection("events").where(filter=firestore.FieldFilter("date", "==", today)).stream()),
        key=lambda e: e.get("time") or "",
    )
    exams = [d.to_dict() for d in db.collection("exams").where(filter=firestore.FieldFilter("date", "==", today)).stream()]
    subjects = {d.id: (d.to_dict() or {}).get("name") for d in db.collection("subjects").stream()} if exams else {}
    ex_txt = [f"examen de {subjects.get(x.get('subjectId')) or 'una asignatura'}" + (f" a las {x['time']}" if x.get("time") else "") for x in exams]

    for name in ("Irene", "David"):
        if not people[name]:
            continue
        other = "David" if name == "Irene" else "Irene"
        mine = [describe(e) for e in events if e.get("who") == name]
        theirs = [describe(e) for e in events if e.get("who") == other]
        lines = []
        if mine:
            lines.append("Tú: " + " · ".join(mine))
        if theirs:
            lines.append(f"{other}: " + " · ".join(theirs))
        if ex_txt:
            lines.append(("Tienes " + " y ".join(ex_txt) + ". ¡Mucha suerte!") if name == "Irene" else ("Irene tiene " + " y ".join(ex_txt) + "."))
        if lines:
            send(people[name], "Hoy tienes cosas apuntadas", "\n".join(lines), "#inicio")


people = members()
nuevas_citas(people)
resumen(people)
print("Hecho:", now.isoformat())
