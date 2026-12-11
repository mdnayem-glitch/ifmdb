import { Document } from "mongoose";

export interface ILink {
  label: string;
  url: string;
}

export interface IStat {
  value: string;
  label: string;
}

export interface ICard {
  icon: string;
  title: string;
  description: string;
}

export interface IAboutUsContent {
  hero: {
    badge: string;
    title: string;
    highlight: string;
    description: string;
    primaryButton: ILink;
    secondaryButton: ILink;
  };
  stats: IStat[];
  services: {
    badge: string;
    title: string;
    subtitle: string;
    items: ICard[];
  };
  mission: {
    badge: string;
    title: string;
    description: string;
    note: string;
    values: ICard[];
  };
  cta: {
    title: string;
    subtitle: string;
    button: ILink;
  };
}

export interface IAboutUs extends IAboutUsContent, Document {
  createdAt: Date;
  updatedAt: Date;
}
