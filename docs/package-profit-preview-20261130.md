# Admin paket qazanc önizləməsi

Yalnız admin paket redaktorunda, cari satış qiyməti və mövcud payment-costs mənbəyindən alınmış AZN maya ilə işləyir. Maya qaralaması varsa onu istifadə edir və saxlanmamış kimi qeyd edir. Epinby costEvidence mayası və qazancı təxmini göstərilir. Naməlum maya sıfır sayılmır. Satışdan 300 basis point yalnız bir dəfə çıxılır; ayrıca vergi yoxdur.

Hesab integer qəpiklədir. 3% yuvarlaqlaşdırması `payment-fees.mjs feeCents` ilə eyni `(cents * 300 + 5000) / 10000` BigInt qaydasındadır. Mənfi qazanc qorunur. Müştərinin qiyməti, mövcud faktiki hesabat, ödəniş/callback və maya saxlama davranışı dəyişdirilmir. Yeni panel heç bir API yazısı yaratmır.

Yoxlama: 24.99 / 21.78 → 0.75 komissiya / 2.46 qazanc; mənfi, naməlum və sıfır maya; vergül daxil etmə; 10000 məbləğin mövcud maliyyə qaydası ilə tutuşdurulması. Chrome/WebKit 320/390/430/1440: qiymət inputu, maya refresh, saxlanmamış qiymətin qorunması, manual maya qaralaması və lokal qaralama saxlama. Təchizatçı paket redaktoru üzrə mövcud regressiya ayrıca keçirilir. Canlı sınaq yalnız oxuma ilədir; alış, ödəniş və maya saxlama əməliyyatı yoxdur.
