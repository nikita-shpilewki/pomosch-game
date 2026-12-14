# Сторонние компоненты

## Leaflet

Copyright (c) 2010–2024 Vladimir Agafonkin. Copyright (c) 2010–2011 CloudMade.

Распространяется по лицензии BSD 2-Clause. Полный текст лицензии: https://github.com/Leaflet/Leaflet/blob/main/LICENSE

Локальные файлы библиотеки находятся в `assets/vendor/leaflet/`. Для картографической подложки используется внешний тайловый сервис Esri; Leaflet и контурный фон хранятся локально.

## Natural Earth

Границы стран подготовлены на основе набора Natural Earth `ne_110m_admin_0_countries`. Данные Natural Earth находятся в общественном достоянии: https://www.naturalearthdata.com/about/terms-of-use/

Локальный файл `assets/basemap.js` содержит только упрощённые контуры стран, необходимые для фоновой карты.

## Esri World Light Gray Base

Светлая картографическая подложка без отдельного слоя подписей: `Canvas/World_Light_Gray_Base`. Загружается из сети через тайловый сервис ArcGIS.

Источники и атрибуция: Esri, HERE, Garmin, © OpenStreetMap contributors и GIS User Community. Описание набора и условия атрибуции: https://doc.arcgis.com/en/data-appliance/2022/maps/world-light-gray-base.htm

## Nominatim / OpenStreetMap

Обзорные координаты населённых пунктов в `public/data/report.json` подготовлены по данным Nominatim и OpenStreetMap. Во время просмотра отчёта запросы к Nominatim не выполняются.

Данные © OpenStreetMap contributors, лицензия ODbL: https://www.openstreetmap.org/copyright

Две спорные связки «регион — населённый пункт» не получили автоматических координат и отмечены в отчёте как требующие сверки.
