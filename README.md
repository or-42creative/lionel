# ליונל

אפליקציית משימות בעברית, מימין לשמאל: משימות שצריך לנהל. Next.js 15, React 19, Tailwind 4 ו-Postgres.

## מה יש
- שתי סביבות, **עבודה** ו**פרטי**. לכל אחד יש מרחב פרטי, ו"עבודה" הוא הארגון.
- רשימות אישיות, משותפות ורשימות קניות, עם גרירה לשינוי סדר ואימוג'י לכל רשימה.
- הוספה מהירה שמבינה עברית: "להתקשר לדני מחר 10:00 !".
- משימות חוזרות, תתי משימות, נודניק, תזכורות, פולואו אפ ומעקב אחרי מי שמחכים לתשובה שלו.
- "לא יקרה": סגירה בלי ביצוע, שלא נספרת ולא שוברת משימה חוזרת.
- יומן לכל משימה: מה קרה ולמה, משותף לאדם ולעוזרים, ובחירה מי מטפל.
- ארגונים: יצירה, קישור הזמנה, הצטרפות לפי דומיין, שיתוף רשימות והעברת משימה באישור.
- מצב גיימינג: יהלומים, אתגרים, תיבות, חנות, אווטארים ודירוג.
- שרת MCP, לחיבור ל-Claude ולעוזרים אחרים.
- אפליקציה להתקנה בטלפון (PWA).

## הרצה מקומית
```
npm install
npx --package=@electric-sql/pglite-socket pglite-server -p 54329 -m 10
```
המסד הזה זמני, בזיכרון. אפשר כל Postgres אחר. בקובץ `.env.local`:
```
DATABASE_URL=postgres://postgres@127.0.0.1:54329/postgres?sslmode=disable
LIONEL_DEV_LOGIN=1
```
ואז, בחלון שני:
```
npm run dev -- -p 3100
```
כניסה בלי גוגל, רק במחשב המקומי: http://localhost:3100/api/lionel/auth/dev?email=noa@example.com

הטבלאות נוצרות לבד בפנייה הראשונה (`lib/schema.ts`).

## העלאה לאוויר
כל שרת שמריץ Next.js, עם המשתנים שב-`.env.example`. להתחברות צריך לקוח OAuth של גוגל, עם כתובת החזרה `/api/lionel/auth/callback`.

## חיבור ל-Claude
ב-Claude: Settings > Connectors > Add custom connector, עם הכתובת `https://<הכתובת שלכם>/api/lionel/mcp`.

## מבנה
```
app/                  דפים ו-API
components/lionel/    הממשק
lib/lionel/service.ts השאילתות וההרשאות
lib/lionel/ops.ts     השינויים, כ-{op}
lib/lionel/identity.ts אנשים וארגונים
lib/lionel/game*.ts   מצב הגיימינג
lib/lionel/mcp.ts     הכלים ל-Claude
lib/schema.ts         הסכימה
```

## בדיקות
```
npm run check
npm run lionel-orgs:selftest
npm run lionel-agents:selftest
npm run lionel-game:selftest
```
בדיקות הארגונים והעוזרים צריכות `DATABASE_URL` של מסד מקומי וריק.
