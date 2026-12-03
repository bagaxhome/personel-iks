import { DRIVING_LICENSE_CLASSES, EDUCATION_LEVELS, FAMILY_RELATIONS, GENDERS, LANGUAGE_LEVELS } from '@iks/shared';
import type { RecordField } from './record-section';

export const RECORD_DEFS: Record<string, { title: string; fields: RecordField[] }> = {
  'emergency-contacts': {
    title: 'Acil durum kişileri',
    fields: [
      { key: 'fullName', label: 'Ad soyad', required: true },
      { key: 'relation', label: 'Yakınlık', required: true },
      { key: 'phone', label: 'Telefon', required: true },
    ],
  },
  educations: {
    title: 'Eğitim',
    fields: [
      { key: 'level', label: 'Düzey', type: 'select', options: EDUCATION_LEVELS, required: true },
      { key: 'school', label: 'Okul', required: true },
      { key: 'department', label: 'Bölüm' },
      { key: 'graduationYear', label: 'Mezuniyet yılı', type: 'number' },
    ],
  },
  certifications: {
    title: 'Sertifikalar',
    fields: [
      { key: 'name', label: 'Sertifika', required: true },
      { key: 'issuer', label: 'Veren kurum' },
      { key: 'issueDate', label: 'Veriliş', type: 'date' },
      { key: 'expiryDate', label: 'Geçerlilik sonu', type: 'date' },
    ],
  },
  languages: {
    title: 'Yabancı diller',
    fields: [
      { key: 'language', label: 'Dil', required: true },
      { key: 'level', label: 'Seviye', type: 'select', options: LANGUAGE_LEVELS, required: true },
      { key: 'certificate', label: 'Belge (YDS, IELTS…)' },
    ],
  },
  'driving-licenses': {
    title: 'Ehliyet',
    fields: [
      { key: 'classes', label: `Sınıflar (${DRIVING_LICENSE_CLASSES.slice(0, 6).join(', ')}…)`, type: 'list', required: true },
      { key: 'licenseNo', label: 'Belge no' },
      { key: 'issueDate', label: 'Veriliş', type: 'date' },
      { key: 'expiryDate', label: 'Geçerlilik sonu', type: 'date' },
    ],
  },
  'family-members': {
    title: 'Aile bilgileri',
    fields: [
      { key: 'relation', label: 'Yakınlık', type: 'select', options: FAMILY_RELATIONS, required: true },
      { key: 'fullName', label: 'Ad soyad', required: true },
      { key: 'nationalId', label: 'T.C. kimlik no', hideInTable: true },
      { key: 'birthDate', label: 'Doğum tarihi', type: 'date' },
      { key: 'gender', label: 'Cinsiyet', type: 'select', options: GENDERS, hideInTable: true },
      { key: 'isWorking', label: 'Çalışıyor', type: 'checkbox' },
      { key: 'isDependent', label: 'Bakmakla yükümlü', type: 'checkbox' },
      { key: 'hasHealthInsurance', label: 'Sağlık sigortası', type: 'checkbox' },
    ],
  },
  'bank-accounts': {
    title: 'Banka hesapları',
    fields: [
      { key: 'bankName', label: 'Banka', required: true },
      { key: 'iban', label: 'IBAN', required: true },
      { key: 'isPrimary', label: 'Maaş hesabı', type: 'checkbox' },
    ],
  },
};
