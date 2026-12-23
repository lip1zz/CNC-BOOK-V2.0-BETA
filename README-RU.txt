CNC-BOOK V2.0 BETA — проекты упаковки Windows и Android

В ЭТОМ АРХИВЕ ИСХОДНИКИ ПРОЕКТОВ, А НЕ ГОТОВЫЕ EXE/APK.
Сборка бинарников требует Windows toolchain для NSIS и Android SDK/Gradle.

WINDOWS 10/11
- Windows 10 x86: поддержка 32-bit через Electron 22.3.27 ia32.
- Windows 10 x64: Electron x64.
- Windows 11: только x64 (сама Windows 11 не выпускается в 32-bit редакции).
- Установщик создаёт ярлыки рабочего стола и меню Пуск, запись удаления.

Сборка на Windows 10/11:
1. Установить Node.js 18 LTS (для Electron 22) и Git не требуется.
2. Открыть папку windows в терминале.
3. Выполнить: npm install
4. Выполнить: npm run dist:win
5. Установщики появятся в windows/dist. Проверить x86 на Windows 10 32-bit,
   x64 на Windows 10/11 64-bit. Сборка x86 может быть недоступна на некоторых
   новых версиях Windows/Electron, поэтому закреплена версия Electron 22.

ANDROID
- Проект Android Studio, minSdk 23 (Android 6.0+).
- Веб-интерфейс и данные включены локально в assets/site.
- Приложение открывает локальную копию через WebViewAssetLoader, интернет
  для работы справочника не требуется.

Сборка:
1. Установить Android Studio и Android SDK Platform 35.
2. Открыть папку android в Android Studio и дождаться синхронизации Gradle.
3. Build > Build Bundle(s) / APK(s) > Build APK(s).
4. APK будет в android/app/build/outputs/apk/debug/.
5. Для распространения создать release APK и подписать собственным ключом
   через Build > Generate Signed Bundle / APK.

ВАЖНО
- Проверить интерфейс и все калькуляторы на реальных устройствах после сборки.
- Debug APK не предназначен для публикации в Google Play.
- Исходный сайт не изменялся, GitHub не затрагивался.
