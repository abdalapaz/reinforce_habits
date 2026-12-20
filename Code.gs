const HABIT_HEADERS = ["id", "name", "emoji", "goal", "active", "createdAt"];
const ENTRY_HEADERS = ["habitId", "date", "done", "result"];
const SPREADSHEET_PROPERTY = "RITUAL_SPREADSHEET_ID";
const SPREADSHEET_NAME = "Ritual - Hábitos";

function doGet() {
  return HtmlService.createTemplateFromFile("index")
    .evaluate()
    .setTitle("Ritual — tus hábitos, día a día")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function setupSpreadsheet() {
  return withScriptLock_(function () {
    const properties = PropertiesService.getScriptProperties();
    let spreadsheetId = properties.getProperty(SPREADSHEET_PROPERTY);
    let spreadsheet;

    if (spreadsheetId) {
      spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    } else {
      spreadsheet = SpreadsheetApp.create(SPREADSHEET_NAME);
      spreadsheetId = spreadsheet.getId();
      properties.setProperty(SPREADSHEET_PROPERTY, spreadsheetId);
      const defaultSheet = spreadsheet.getSheetByName("Sheet1");
      if (defaultSheet && defaultSheet.getLastRow() === 0) defaultSheet.setName("Habits");
    }

    ensureSheet_(spreadsheet, "Habits", HABIT_HEADERS);
    ensureSheet_(spreadsheet, "Entries", ENTRY_HEADERS);

    return { url: spreadsheet.getUrl() };
  });
}

function getTrackerData() {
  const spreadsheet = getSpreadsheet_();
  const habitRows = readRows_(spreadsheet.getSheetByName("Habits"), HABIT_HEADERS.length);
  const entryRows = readRows_(spreadsheet.getSheetByName("Entries"), ENTRY_HEADERS.length);
  const habits = habitRows.map(function (row) {
    return {
      id: String(row[0]),
      name: String(row[1]),
      emoji: String(row[2]),
      goal: String(row[3] || ""),
      active: readBoolean_(row[4], "active"),
      createdAt: row[5] instanceof Date ? row[5].toISOString() : String(row[5] || ""),
      entries: {},
    };
  });
  const habitsById = {};

  habits.forEach(function (habit) {
    if (habitsById[habit.id]) {
      throw new Error("La hoja contiene identificadores de hábitos duplicados.");
    }
    habitsById[habit.id] = habit;
  });

  entryRows.forEach(function (row) {
    const habitId = String(row[0]);
    const date = String(row[1]);
    const habit = habitsById[habitId];
    if (!habit) {
      throw new Error("La hoja contiene un registro diario sin un hábito asociado.");
    }
    if (!isValidDateKey_(date)) {
      throw new Error("La hoja contiene una fecha inválida en los registros diarios.");
    }
    if (Object.prototype.hasOwnProperty.call(habit.entries, date)) {
      throw new Error("La hoja contiene registros diarios duplicados para un hábito y una fecha.");
    }
    habit.entries[date] = {
      done: readBoolean_(row[2], "done"),
      result: String(row[3] || ""),
    };
  });

  return { habits: habits };
}

function createHabit(payload) {
  const name = validateText_(payload && payload.name, "El nombre", 60, true);
  const emoji = validateText_(payload && payload.emoji, "El emoji", 12, true);
  const goal = validateText_(payload && payload.goal, "La meta", 120, false);

  return withScriptLock_(function () {
    const sheet = getSpreadsheet_().getSheetByName("Habits");
    const habit = {
      id: Utilities.getUuid(),
      name: name,
      emoji: emoji,
      goal: goal,
      active: true,
      createdAt: new Date().toISOString(),
      entries: {},
    };
    sheet.appendRow([
      habit.id,
      habit.name,
      habit.emoji,
      habit.goal,
      habit.active,
      habit.createdAt,
    ]);
    return habit;
  });
}

function setHabitActive(habitId, active) {
  if (typeof habitId !== "string" || !habitId) {
    throw new Error("El identificador del hábito no es válido.");
  }
  if (typeof active !== "boolean") {
    throw new Error("El estado del hábito no es válido.");
  }

  return withScriptLock_(function () {
    const sheet = getSpreadsheet_().getSheetByName("Habits");
    const rowNumber = findRow_(sheet, 1, habitId);
    if (!rowNumber) {
      throw new Error("No se encontró el hábito solicitado.");
    }
    sheet.getRange(rowNumber, 5).setValue(active);
    return { id: habitId, active: active };
  });
}

function updateDailyEntry(habitId, date, changes) {
  if (typeof habitId !== "string" || !habitId) {
    throw new Error("El identificador del hábito no es válido.");
  }
  if (!isValidDateKey_(date)) {
    throw new Error("La fecha del registro no es válida.");
  }
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    throw new Error("Los cambios del registro diario no son válidos.");
  }

  const hasDone = Object.prototype.hasOwnProperty.call(changes, "done");
  const hasResult = Object.prototype.hasOwnProperty.call(changes, "result");
  if ((!hasDone && !hasResult)
      || (hasDone && typeof changes.done !== "boolean")
      || (hasResult && typeof changes.result !== "string")) {
    throw new Error("Los cambios del registro diario no son válidos.");
  }
  if (hasResult && changes.result.length > 120) {
    throw new Error("El resultado diario no puede superar los 120 caracteres.");
  }

  return withScriptLock_(function () {
    const spreadsheet = getSpreadsheet_();
    const habitRow = findRow_(spreadsheet.getSheetByName("Habits"), 1, habitId);
    if (!habitRow) {
      throw new Error("No se encontró el hábito solicitado.");
    }
    const active = readBoolean_(
      spreadsheet.getSheetByName("Habits").getRange(habitRow, 5).getValue(),
      "active"
    );
    if (!active) {
      throw new Error("No se puede registrar un hábito pausado.");
    }

    const sheet = spreadsheet.getSheetByName("Entries");
    const rowNumber = findEntryRow_(sheet, habitId, date);
    const previous = rowNumber
      ? sheet.getRange(rowNumber, 1, 1, ENTRY_HEADERS.length).getValues()[0]
      : null;
    const done = hasDone ? changes.done : previous ? readBoolean_(previous[2], "done") : false;
    const result = hasResult ? changes.result.trim() : previous ? String(previous[3] || "") : "";

    if (!done && !result) {
      if (rowNumber) sheet.deleteRow(rowNumber);
      return { habitId: habitId, date: date, done: false, result: "" };
    }

    const values = [[habitId, date, done, result]];
    if (rowNumber) {
      sheet.getRange(rowNumber, 1, 1, ENTRY_HEADERS.length).setValues(values);
    } else {
      sheet.appendRow(values[0]);
    }

    return { habitId: habitId, date: date, done: done, result: result };
  });
}

function getSpreadsheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!spreadsheetId) {
    throw new Error("Primero ejecuta setupSpreadsheet desde el editor de Apps Script.");
  }

  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  if (!spreadsheet.getSheetByName("Habits") || !spreadsheet.getSheetByName("Entries")) {
    throw new Error("Faltan pestañas de datos. Ejecuta setupSpreadsheet desde Apps Script.");
  }
  return spreadsheet;
}

function ensureSheet_(spreadsheet, name, headers) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    if (name === "Entries") sheet.getRange("B:B").setNumberFormat("@");
    return;
  }

  const currentHeaders = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
  if (!headers.every(function (header, index) {
    return currentHeaders[index] === header;
  })) {
    throw new Error("La pestaña " + name + " tiene encabezados inesperados.");
  }
}

function readRows_(sheet, columnCount) {
  if (!sheet) throw new Error("No se encontró una pestaña de datos configurada.");
  const lastRow = sheet.getLastRow();
  return lastRow < 2 ? [] : sheet.getRange(2, 1, lastRow - 1, columnCount).getValues();
}

function findRow_(sheet, column, value) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const values = sheet.getRange(2, column, lastRow - 1, 1).getValues();
  for (let index = 0; index < values.length; index += 1) {
    if (String(values[index][0]) === value) return index + 2;
  }
  return 0;
}

function findEntryRow_(sheet, habitId, date) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const values = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
  for (let index = 0; index < values.length; index += 1) {
    if (values[index][0] === habitId && values[index][1] === date) return index + 2;
  }
  return 0;
}

function validateText_(value, label, maxLength, required) {
  if (typeof value !== "string") {
    throw new Error(label + " debe ser texto.");
  }
  const text = value.trim();
  if (required && !text) throw new Error(label + " es obligatorio.");
  if (text.length > maxLength) {
    throw new Error(label + " no puede superar los " + maxLength + " caracteres.");
  }
  return text;
}

function readBoolean_(value, fieldName) {
  if (value === true || String(value).toUpperCase() === "TRUE") return true;
  if (value === false || String(value).toUpperCase() === "FALSE") return false;
  throw new Error("La columna " + fieldName + " contiene un valor inválido.");
}

function isValidDateKey_(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split("-").map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0]
    && date.getUTCMonth() === parts[1] - 1
    && date.getUTCDate() === parts[2];
}

function withScriptLock_(callback) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}
