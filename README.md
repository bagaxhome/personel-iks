# İKYS — İnsan Kaynakları ve Personel Takip Sistemi

50–500 çalışanlı Türk şirketleri için web tabanlı İK sistemi. 4857 sayılı İş Kanunu, 6698 sayılı KVKK ve SGK mevzuatı gözetilerek 7 fazda geliştirilmektedir.

**Durum: Faz 1 (temel altyapı)** — kimlik doğrulama, rol/yetki, organizasyon, personel özlük, Excel içe/dışa aktarma, denetim kaydı.

## Hızlı başlangıç (Docker)

```bash
docker compose up -d --build
```

| Adres | Açıklama |
|---|---|
| http://localhost:3000 | Web arayüzü |
| http://localhost:4000/api/docs | API dokümantasyonu (Swagger / OpenAPI) |
| http://localhost:9001 | MinIO konsolu (minioadmin / minioadmin) |

İlk açılışta `migrate` servisi veritabanı şemasını kurar ve örnek veriyi yükler (veri varsa seed atlanır). Veritabanı Türkçe sıralama için ICU `tr-TR` ile oluşturulur.

Bilgisayarınızda 5432 portu doluysa: `POSTGRES_PORT=5433 docker compose up -d --build`

### Demo kullanıcılar

Tüm şifreler: `Demo12345!` (`SEED_DEMO_PASSWORD` ile değiştirilebilir)

| E-posta | Rol | Gördüğü |
|---|---|---|
| admin@ornek.com.tr | Süper Admin | Her şey, kullanıcı/rol yönetimi |
| ik.yonetici@ornek.com.tr | İK Yöneticisi | Tüm personel, maaş dahil |
| ik.uzman@ornek.com.tr | İK Uzmanı | Tüm personel, **maaş ve IBAN hariç** |
| bt.yonetici@ornek.com.tr | Departman Yöneticisi | Yalnızca kendi ekibi (alt birimler dahil), hassas alanlar maskeli |
| calisan@ornek.com.tr | Çalışan | Yalnızca kendi profili |

Örnek veri: 1 şirket, 2 şube, 5 departman (+3 alt birim), 12 pozisyon, 30 personel (maaş geçmişi, banka, eğitim, aile bilgileriyle).

> Geliştirme ortamında 2FA zorunluluğu kapalıdır (`TWO_FACTOR_ENFORCED=false`). Üretimde `true` yapıldığında Süper Admin ve İK Yöneticisi ilk girişte kimlik doğrulayıcı uygulama kurmak zorundadır.

## Geliştirme ortamı (Docker olmadan)

Gereksinimler: Node.js 22+, pnpm 10, PostgreSQL 16+, Redis 7. MinIO yalnızca dosya yüklemede gerekir.

```bash
cp .env.example .env          # anahtarları doldurun (aşağıya bakın)
pnpm install
createdb --locale-provider=icu --icu-locale=tr-TR --locale=C.UTF-8 -T template0 iks
pnpm db:migrate && pnpm db:seed
pnpm build --filter=@iks/shared --filter=@iks/db
pnpm dev                      # API :4000, web :3000
pnpm --filter @iks/api dev:worker   # (QUEUE_ENABLED=true ise) arka plan işleri
```

Anahtar üretimi:

```bash
echo "JWT_ACCESS_SECRET=$(openssl rand -base64 48)"
echo "FIELD_ENCRYPTION_KEYS=1:$(openssl rand -base64 32)"
echo "BLIND_INDEX_KEY=$(openssl rand -base64 32)"
```

## Testler

```bash
pnpm test                               # birim testleri (TCKN/IBAN doğrulama, şemalar, organizasyon)
pnpm --filter @iks/api test:e2e         # API uçtan uca: ayrı "iks_e2e" veritabanını sıfırdan kurar
pnpm --filter @iks/web test:e2e         # arayüz duman testleri (Playwright; API ve web çalışıyor olmalı)
```

API e2e testleri; giriş, kilitleme, refresh token rotasyonu ve yeniden kullanım tespiti, 2FA zorunluluğu, rol bazlı kapsam (İK 30 / yönetici kendi ekibi / çalışan kendisi), alan maskeleme, organizasyon döngü kontrolü, görev/maaş değişikliği, işten çıkış, Excel içe/dışa aktarma ve denetim kaydını kapsar.

## Mimari

```
apps/
  api/        NestJS 11 — REST API (+ src/worker.ts: aynı kod tabanından BullMQ worker süreci)
  web/        Next.js 15 (App Router) + Tailwind + shadcn tarzı bileşenler, TanStack Query, next-intl (TR/EN)
packages/
  db/         Prisma şeması, migration'lar, seed, alan şifreleme (FieldCrypto)
  shared/     API ve web'in ortak kullandığı Zod şemaları, TCKN/IBAN doğrulayıcıları, yetki tanımları
infra/
  docker/     Dockerfile (api ve web hedefleri)
  backup/     pg_dump tabanlı periyodik yedek betiği
```

**Güvenlik ve KVKK**

- Şifreler argon2id ile saklanır; şifre politikası en az 10 karakter, büyük/küçük harf ve rakam.
- Erişim belirteci 15 dk (yalnızca bellekte), yenileme belirteci httpOnly + SameSite=strict çerezde, her kullanımda döner; çalınan belirteç tekrar kullanılırsa tüm oturum ailesi iptal edilir. Hareketsizlik zaman aşımı ve başarısız girişte hesap kilitleme vardır.
- TC kimlik no, IBAN, maaş, sağlık ve engellilik bilgileri veritabanında AES-256-GCM ile şifrelidir. Arama için HMAC kör indeks kullanılır. Anahtarlar sürümlüdür (rotasyon desteklenir).
- Yetki modeli: `modül:işlem` + kapsam (kendi / ekip / şube / şirket / tümü) ve hassas alanlar için ayrı alan yetkileri. Roller arayüzden düzenlenebilir.
- Tüm veri değişiklikleri kim/ne zaman/eski değer/yeni değer olarak denetim kaydına yazılır (şifreli alanların değeri yazılmaz). Denetim tablosu veritabanı tetikleyicisiyle değiştirilemez/silinemez.
- Silme işlemleri yumuşak silmedir (`deletedAt`).
- Tek şirket kurulumu: tablolardaki `tenantId` sabit değerle tutulur; ileride çok şirketli yapıya geçişi kolaylaştırmak içindir.

## Üretime alma notları

- `.env` içindeki tüm anahtarları yeniden üretin; `docker-compose.yml` içindeki varsayılan anahtarlar yalnızca yerel deneme içindir.
- `TWO_FACTOR_ENFORCED=true`, HTTPS arkasında `COOKIE_SECURE=true`.
- **Şifreleme anahtarı kaybolursa şifreli veriler geri getirilemez.** Anahtarları yedeklerden ayrı, güvenli bir yerde saklayın.
- Yedekler `./backups` klasörüne günlük alınır (varsayılan 14 gün saklama). Geri yükleme: `pg_restore --clean --if-exists -d iks backups/iks-....dump`

## Faz planı

1. ✅ İskelet, Docker, auth, RBAC, organizasyon, personel özlük, audit log
2. Doküman yönetimi, izin, bildirim (e-posta), çalışan self-servis
3. PDKS / puantaj
4. Bordro (yasal oranlar yıllık parametre tablolarından okunur, kodda sabit değer yoktur)
5. İşe alım, işe başlatma/çıkış süreçleri, zimmet
6. Performans, eğitim, İSG, masraf, duyuru
7. Dashboard, raporlama, KVKK araçları, güvenlik sertleştirme

## Faz 1 bilinen eksikler

- Şifremi unuttum akışı ve e-posta gönderimi Faz 2'de (bildirim modülüyle) gelecek. Şimdilik yönetici, kullanıcılar ekranından geçici şifre üretir.
- Örnek izin ve puantaj verisi, bu tablolar Faz 2 ve Faz 3'te eklendiğinde seed'e eklenecek.
- Faz 1'de yasal oran/tutar kullanan bir hesaplama yoktur; yasal parametre tabloları Faz 2 (izin) ve Faz 4 (bordro) ile gelecek.
- Personel fotoğrafı ve özlük belgeleri (MinIO'ya yükleme) Faz 2 doküman modülünde.
- Aile bireyi güncellemesi tüm alanların gönderilmesini bekler (kısmi güncelleme yok).
- Veritabanı işlemi (transaction) geri alındığında, o işlem içindeki denetim kayıtları da geri alınır; bu beklenen davranıştır ama başarısız denemeler denetimde görünmez (yalnızca giriş denemeleri ayrı tabloda tutulur).
