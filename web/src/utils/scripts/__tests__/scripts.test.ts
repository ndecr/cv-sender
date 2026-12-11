import { describe, expect, it } from 'vitest';
import {
  buildQueryString,
  formatBytes,
  getMxDotClass,
  getMxDotTitle,
  getPriorityBadgeClass,
  TEMPLATE_VARIABLES,
} from '..';
import type { Company, SenderProfile } from '../../types';

describe('utils/scripts', () => {
  it('buildQueryString ignore null, undefined, false et chaînes vides', () => {
    expect(buildQueryString(undefined)).toBe('');
    expect(
      buildQueryString({
        page: 2,
        pageSize: 25,
        search: 'lyon',
        onlyWithEmail: true,
        onlyJobEmail: false,
        sector: '',
        runId: null,
      })
    ).toBe('?page=2&pageSize=25&search=lyon&onlyWithEmail=true');
  });

  it('formatBytes formate en octets, Ko et Mo', () => {
    expect(formatBytes(512)).toBe('512 o');
    expect(formatBytes(2048)).toBe('2.0 Ko');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 Mo');
  });

  it('TEMPLATE_VARIABLES résout les exemples en direct depuis une entreprise et un profil', () => {
    const company = {
      nom_marque: 'Acme Tech',
      nom_commercial: 'ACME TECH',
      raison_sociale: 'ACME TECH SAS',
      poste: 'Tech Lead',
      contact_name: 'Camille Durand',
      secteur: 'Tech & Logiciel',
      commune: 'LYON',
      effectif: '20 à 49 salariés',
    } as Company;

    const profile = {
      firstName: 'Alex',
      lastName: 'Martin',
      defaultPoste: 'Développeur Full-Stack',
    } as SenderProfile;

    const byToken = Object.fromEntries(
      TEMPLATE_VARIABLES.map((v) => [v.token, v.resolveExample(company, profile)])
    );

    expect(byToken['{{companyName}}']).toBe('Acme Tech');
    expect(byToken['{{poste}}']).toBe('Tech Lead');
    expect(byToken['{{contactName}}']).toBe('Camille Durand');
    expect(byToken['{{senderName}}']).toBe('Alex Martin');
    expect(byToken['{{ville}}']).toBe('LYON');
  });

  it('résout les classes badges priorité et statuts MX', () => {
    expect(getPriorityBadgeClass('A')).toBe('badge-a');
    expect(getPriorityBadgeClass('B')).toBe('badge-b');
    expect(getPriorityBadgeClass('C')).toBe('badge-c');
    expect(getMxDotClass(true)).toBe('valid');
    expect(getMxDotClass(false)).toBe('invalid');
    expect(getMxDotClass(null)).toBe('unknown');
    expect(getMxDotTitle(true)).toContain('valide');
    expect(getMxDotTitle(false)).toContain('invalide');
    expect(getMxDotTitle(null)).toContain('non encore');
  });
});
