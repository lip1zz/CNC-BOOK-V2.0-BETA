CNC-BOOK V2.0 BETA — GitHub Actions сборка Windows + Android

ЧТО ПОЛУЧИШЬ
- Windows: два установщика NSIS — x86 (для Windows 10 32-bit) и x64 (для Windows 10/11 64-bit).
- Android: debug APK для установки вручную (Android 6.0+ согласно minSdk проекта).

КАК ДОБАВИТЬ В СВОЙ РЕПОЗИТОРИЙ
1. Скачай ZIP и распакуй его на компьютере.
2. Открой GitHub Desktop. Если он не установлен, скачай его с desktop.github.com.
3. В GitHub Desktop выбери File → Clone repository, вкладка URL.
4. Вставь: https://github.com/lip1zz/CNC-BOOK-V2.0-BETA.git и клонируй репозиторий.
5. Открой локальную папку репозитория через Repository → Show in Explorer.
6. Скопируй ВСЁ содержимое распакованной папки сборки в корень репозитория. Должны появиться папки .github, android, windows и README-CI-RU.txt. Если Windows спросит о замене файлов, соглашайся только для папок android/windows, если они уже существуют и ты понимаешь, что заменяется.
7. В GitHub Desktop появятся изменения. В поле Summary напиши: Add Windows and Android build workflow.
8. Нажми Commit to main, затем Push origin.

КАК ЗАПУСТИТЬ СБОРКУ
1. Открой страницу репозитория на GitHub.
2. Перейди во вкладку Actions.
3. Выбери слева workflow “Build CNC-BOOK installers”.
4. Нажми Run workflow → Run workflow.
5. Дождись зелёной галочки. Обычно сборка занимает несколько минут, но GitHub может задержать очередь.

КАК СКАЧАТЬ ГОТОВЫЕ ФАЙЛЫ
1. Открой завершённый запуск workflow.
2. Внизу страницы найди Artifacts.
3. Скачай CNC-BOOK-Windows-installers.zip и CNC-BOOK-Android-APK.zip.
4. Распакуй архивы. В Windows будут .exe, в Android — .apk.

ВАЖНЫЕ ОГРАНИЧЕНИЯ
- Windows 11 существует только в 64-bit варианте. x86 установщик предназначен для Windows 10 32-bit.
- Android APK собирается как debug APK без твоего личного ключа подписи. Для личной установки подходит; для Google Play и обновлений с сохранением подписи нужен отдельный release keystore.
- При первой сборке GitHub скачает Electron, Gradle и Android-зависимости из интернета.
- GitHub Actions не публикует сайт и не меняет его содержимое. Workflow только собирает приложения.
- После сборки проверь установку и запуск на реальных устройствах. Я не могу проверить их на твоём ПК/телефоне из этой среды.
- Если сборка упадёт, открой красный job, скопируй последние 30–50 строк ошибки из лога и пришли сюда.
