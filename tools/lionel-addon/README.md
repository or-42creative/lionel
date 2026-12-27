# ליונל בג'ימייל וביומן

תוסף צד (Google Workspace Add-on): משימות היום, סימון בוצע, הוספה מהירה, מתג עבודה / פרטי,
"משימה מהמייל" (עם קישור למייל ו"מחכה לתשובה") ו"משימה מהאירוע".
הקוד: `Code.gs` ו-`appsscript.json`. אין בו סודות.

## התקנה (פעם אחת, בערך 10 דקות)
1. [script.google.com](https://script.google.com) > פרויקט חדש בשם "ליונל". מהחשבון שלכם.
2. הגדרות הפרויקט (⚙️) > לסמן "Show appsscript.json". להדביק את התוכן של `appsscript.json` ואת `Code.gs`.
3. בעורך: לבחור את הפונקציה `showAudience` > Run > לאשר הרשאות. ביומן הריצה מופיע `aud: ...`.
4. בשרת של ליונל: משתנה סביבה `LIONEL_ADDON_AUDIENCES` עם הערך הזה (כמה ערכים: מופרדים בפסיק), ופריסה מחדש.
5. Deploy > Test deployments > Google Workspace Add-on > Install. מרעננים את ג'ימייל: ליונל מופיע בפס הצד מימין (או משמאל).

## לכל המשרד
אדמין של Google Workspace: Deploy > New deployment (Add-on), ואז ב-[Google Cloud](https://console.cloud.google.com)
פרויקט רגיל במקום ברירת המחדל, Google Workspace Marketplace SDK במצב Private, והתקנה לכל הדומיין מ-admin.google.com.
אחרי המעבר לפרויקט רגיל ה-aud משתנה: להריץ שוב את `showAudience` ולהוסיף את הערך החדש ל-`LIONEL_ADDON_AUDIENCES`.

## איך זה מתחבר
התוסף שולח לליונל את אסימון הזהות של גוגל של מי שמשתמש בו. ליונל בודק אצל גוגל שהאסימון אמיתי,
שהוא הונפק לתוסף הזה (aud), ושהכתובת מאומתת ולא חסומה. ראו `lib/lionel/auth.ts`.
