import React from 'react';
import type {StorageLocation} from '../shared/cloud-contracts';
import {t,useLanguage} from './i18n';
export function StorageBadge({storage}:{storage?:StorageLocation}){useLanguage();if(!storage||!storage.cloudCount)return null;return <span className={`storage-badge storage-${storage.kind}`} title={t('云端和本地都找到了这件素材。下载前请对照文件名和版本号。')}>{storage.kind==='both'?t('云端与本地'):t('仅云端记录')}</span>}
