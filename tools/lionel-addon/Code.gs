/**
 * ליונל בצד של ג'ימייל וביומן (Google Workspace Add-on).
 *  - בכל מקום: משימות היום, סימון בוצע, הוספה מהירה, ומתג עבודה / פרטי.
 *  - במייל פתוח: "משימה מהמייל" עם הנושא, קישור למייל, ואפשרות "מחכה לתשובה".
 *  - באירוע ביומן: "משימה מהאירוע" עם הכותרת והתאריך.
 * ההתחברות לליונל: אסימון הזהות של גוגל של מי שמשתמש בתוסף (ScriptApp.getIdentityToken),
 * וליונל בודק אותו מול LIONEL_ADDON_AUDIENCES. אין כאן שום סוד. ההתקנה: README.md.
 */

var BASE = "https://lionel.example.com";
var TZ = "Asia/Jerusalem";
var COLORS = { work: "#3f0d45", private: "#0b4f4a" };

// ---------- ליונל ----------

function api_(body) {
  var res = UrlFetchApp.fetch(BASE + "/api/lionel", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + ScriptApp.getIdentityToken() },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  var data = {};
  try {
    data = JSON.parse(res.getContentText());
  } catch (e) {}
  if (res.getResponseCode() >= 300) throw new Error(data.error || "ליונל לא זמין (" + res.getResponseCode() + ")");
  return data;
}

function lists_() {
  var res = UrlFetchApp.fetch(BASE + "/api/lionel", {
    headers: { Authorization: "Bearer " + ScriptApp.getIdentityToken() },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) throw new Error("ליונל לא זמין (" + res.getResponseCode() + ")");
  return JSON.parse(res.getContentText()).lists.filter(function (l) {
    return !l.archived && l.kind === "tasks";
  });
}

function space_() {
  return PropertiesService.getUserProperties().getProperty("space") || "work";
}

function today_() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
}

function addDays_(ymd, n) {
  var d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return Utilities.formatDate(d, "UTC", "yyyy-MM-dd");
}

// ---------- כרטיסים ----------

function header_(subtitle) {
  return CardService.newCardHeader()
    .setTitle("ליונל")
    .setSubtitle(subtitle)
    .setImageUrl(BASE + "/lionel/icon-192.png")
    .setImageStyle(CardService.ImageStyle.CIRCLE);
}

function spaceSection_() {
  var s = space_();
  var set = CardService.newButtonSet();
  ["work", "private"].forEach(function (sp) {
    var b = CardService.newTextButton()
      .setText(sp === "work" ? "💼 עבודה" : "🏡 פרטי")
      .setOnClickAction(CardService.newAction().setFunctionName("onSwitchSpace").setParameters({ space: sp }));
    if (sp === s) b.setTextButtonStyle(CardService.TextButtonStyle.FILLED).setBackgroundColor(COLORS[sp]);
    set.addButton(b);
  });
  return CardService.newCardSection().addWidget(set);
}

function todaySection_() {
  var section = CardService.newCardSection().setHeader("להיום");
  var data;
  try {
    data = api_({ op: "today", space: space_() });
  } catch (e) {
    return section.addWidget(CardService.newTextParagraph().setText("⚠️ " + e.message));
  }
  if (!data.tasks.length) section.addWidget(CardService.newTextParagraph().setText("אין משימות להיום 🎉"));
  data.tasks.slice(0, 15).forEach(function (t) {
    var label = [t.due_time, t.waiting_on ? "להציק ל" + t.waiting_on : "", t.due_date && t.due_date < today_() ? "באיחור" : ""].filter(String).join(" · ");
    section.addWidget(
      CardService.newDecoratedText()
        .setText(t.title)
        .setBottomLabel(label || " ")
        .setWrapText(true)
        .setButton(
          CardService.newTextButton()
            .setText("✓")
            .setOnClickAction(CardService.newAction().setFunctionName("onComplete").setParameters({ id: t.id })),
        ),
    );
  });
  if (data.total > 15) section.addWidget(CardService.newTextParagraph().setText("ועוד " + (data.total - 15)));
  section.addWidget(
    CardService.newTextButton()
      .setText("לכל המשימות")
      .setOpenLink(CardService.newOpenLink().setUrl(BASE + "/lionel")),
  );
  return section;
}

function quickAddSection_() {
  return CardService.newCardSection()
    .setHeader("משימה חדשה להיום")
    .addWidget(CardService.newTextInput().setFieldName("title").setTitle("מה צריך לעשות?"))
    .addWidget(
      CardService.newTextButton()
        .setText("הוספה")
        .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
        .setOnClickAction(CardService.newAction().setFunctionName("onAdd").setParameters({ quick: "1" })),
    );
}

/** טופס משימה מלא (ממייל או מאירוע) */
function taskFormSection_(title, opts) {
  var section = CardService.newCardSection().setHeader(opts.header);
  section.addWidget(CardService.newTextInput().setFieldName("title").setTitle("משימה").setValue(title || ""));

  var listSel = CardService.newSelectionInput().setType(CardService.SelectionInputType.DROPDOWN).setTitle("רשימה").setFieldName("list_id");
  try {
    var all = lists_();
    var mine = all.filter(function (l) {
      return l.space === space_();
    });
    (mine.length ? mine : all).forEach(function (l, i) {
      listSel.addItem(l.name, l.id, i === 0);
    });
    section.addWidget(listSel);
  } catch (e) {
    section.addWidget(CardService.newTextParagraph().setText("⚠️ " + e.message));
  }

  var dueMs = opts.due ? new Date(opts.due + "T00:00:00Z").getTime() : null;
  var dp = CardService.newDatePicker().setTitle("תאריך").setFieldName("due");
  if (dueMs) dp.setValueInMsSinceEpoch(dueMs);
  section.addWidget(dp);
  var tp = CardService.newTimePicker().setTitle("שעה (לא חובה)").setFieldName("time");
  if (opts.time) tp.setHours(opts.time[0]).setMinutes(opts.time[1]);
  section.addWidget(tp);

  if (opts.waitingOn) {
    section.addWidget(
      CardService.newSelectionInput()
        .setType(CardService.SelectionInputType.CHECK_BOX)
        .setFieldName("waiting")
        .addItem("מחכה לתשובה מ" + opts.waitingOn + " (להציק בעוד יומיים)", opts.waitingOn, false),
    );
  }
  section.addWidget(CardService.newTextInput().setFieldName("notes").setTitle("הערות").setMultiline(true).setValue(opts.notes || ""));
  section.addWidget(
    CardService.newTextButton()
      .setText("הוספה לליונל")
      .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
      .setOnClickAction(CardService.newAction().setFunctionName("onAdd")),
  );
  return section;
}

function homeCard_() {
  return CardService.newCardBuilder()
    .setHeader(header_("משימות שצריך לנהל"))
    .addSection(spaceSection_())
    .addSection(quickAddSection_())
    .addSection(todaySection_())
    .build();
}

// ---------- טריגרים ----------

function onHome() {
  return homeCard_();
}

function onGmailMessage(e) {
  GmailApp.setCurrentMessageAccessToken(e.gmail.accessToken);
  var msg = GmailApp.getMessageById(e.gmail.messageId);
  var from = msg.getFrom();
  var name = (from.match(/^"?([^"<]+)"?\s*</) || [])[1] || from.replace(/<.*>/, "").trim() || from;
  var link = "https://mail.google.com/mail/u/0/#all/" + msg.getThread().getId();
  return CardService.newCardBuilder()
    .setHeader(header_("משימה מהמייל"))
    .addSection(spaceSection_())
    .addSection(taskFormSection_(msg.getSubject(), { header: "מהמייל", due: today_(), waitingOn: name.trim(), notes: "מייל: " + link }))
    .addSection(todaySection_())
    .build();
}

function onCalendarEvent(e) {
  var title = "";
  var due = today_();
  var time = null;
  var notes = "";
  try {
    var ev = CalendarApp.getCalendarById(e.calendar.calendarId).getEventById(e.calendar.id);
    if (ev) {
      title = ev.getTitle();
      due = Utilities.formatDate(ev.getStartTime(), TZ, "yyyy-MM-dd");
      if (!ev.isAllDayEvent()) {
        var hm = Utilities.formatDate(ev.getStartTime(), TZ, "HH:mm").split(":");
        time = [Number(hm[0]), Number(hm[1])];
      }
      notes = "אירוע: " + title + " · " + Utilities.formatDate(ev.getStartTime(), TZ, "dd.MM.yy HH:mm");
    }
  } catch (err) {}
  return CardService.newCardBuilder()
    .setHeader(header_("משימה מהאירוע"))
    .addSection(spaceSection_())
    .addSection(taskFormSection_(title, { header: "מהאירוע", due: due, time: time, notes: notes }))
    .addSection(todaySection_())
    .build();
}

// ---------- פעולות ----------

function refresh_(text) {
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText(text))
    .setNavigation(CardService.newNavigation().updateCard(homeCard_()))
    .build();
}

function toast_(text) {
  return CardService.newActionResponseBuilder().setNotification(CardService.newNotification().setText(text)).build();
}

function onSwitchSpace(e) {
  PropertiesService.getUserProperties().setProperty("space", e.parameters.space);
  return refresh_(e.parameters.space === "work" ? "עבודה" : "פרטי");
}

function onComplete(e) {
  try {
    api_({ op: "completeTask", id: e.parameters.id, today: today_() });
    return refresh_("בוצע ✓");
  } catch (err) {
    return toast_(err.message);
  }
}

function onAdd(e) {
  var f = (e.commonEventObject && e.commonEventObject.formInputs) || {};
  var val = function (k) {
    return f[k] && f[k].stringInputs ? f[k].stringInputs.value[0] : "";
  };
  var title = (val("title") || "").trim();
  if (!title) return toast_("חסרה כותרת");
  try {
    var task = { title: title };
    if (e.parameters && e.parameters.quick) {
      task.list_id = api_({ op: "today", space: space_() }).defaultListId;
      task.due_date = today_();
    } else {
      task.list_id = val("list_id");
      if (f.due && f.due.dateInput) task.due_date = Utilities.formatDate(new Date(f.due.dateInput.msSinceEpoch), "UTC", "yyyy-MM-dd");
      if (f.time && f.time.timeInput) {
        var t = f.time.timeInput;
        task.due_time = ("0" + t.hours).slice(-2) + ":" + ("0" + t.minutes).slice(-2);
        if (!task.due_date) task.due_date = today_();
      }
      var notes = val("notes");
      if (notes) task.notes = notes;
      var waiting = val("waiting");
      if (waiting) {
        task.waiting_on = waiting;
        task.follow_up_date = addDays_(today_(), 2);
      }
    }
    api_({ op: "createTask", task: task });
    return refresh_("נוסף לליונל");
  } catch (err) {
    return toast_(err.message);
  }
}

/** להתקנה בלבד: מדפיס ביומן הריצה את ה-aud שצריך להכניס ל-LIONEL_ADDON_AUDIENCES */
function showAudience() {
  var payload = ScriptApp.getIdentityToken().split(".")[1];
  payload += "===".slice((payload.length + 3) % 4);
  var json = Utilities.newBlob(Utilities.base64DecodeWebSafe(payload)).getDataAsString();
  Logger.log("aud: " + JSON.parse(json).aud);
}
