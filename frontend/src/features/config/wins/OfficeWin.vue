<script setup lang="ts">
// The office suite is picked from tiles, as a remote's provider is. A suite Docker runs here connects on the click,
// any other asks for its address in the same window.
import type { PickerText } from '@glimstone/core';
import { FieldRow, PasswordField, PickerWindow, TextField, type PickerItem, type WindowAction } from '@glimstone/vue';
import { computed, reactive, ref } from 'vue';
import type { FoundOffice, OfficeKind } from '@/api/admin';
import { glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { t } from '@/i18n';
import { OFFICE_MARKS, OFFICE_NAMES } from '@/features/config/officeMarks';
import { c } from '@/features/config/shared';
import { eyeWords, keepLetters, PLAIN_PICKER, shake } from '@/ui/kit';
import PickedHead from '@/ui/PickedHead.vue';

type Suite = Exclude<OfficeKind, 'none'>;
export interface OfficeForm { kind: Suite; url: string; secret: string }

const props = defineProps<{ selected: OfficeKind; url?: string; secretSet?: boolean; edit?: boolean; found?: FoundOffice[] }>();
const emit = defineEmits<{ join: [server: FoundOffice]; save: [office: OfficeForm]; close: [] }>();

const items = computed<PickerItem[]>(() => Object.entries(OFFICE_NAMES).map(([id, label]) => ({ id, label, mark: OFFICE_MARKS[id as Suite] })));
const text = computed<PickerText>(() => ({
  search: c('integrations.officeSearch'),
  none: c('integrations.officeSearchNone'),
  clear: c('remotes.clear'),
  close: t('core.close'),
  cancel: t('core.cancel'),
  back: c('back'),
}));

const picked = ref<Suite | null>(props.edit && props.selected !== 'none' ? props.selected : null);
const form = reactive({ url: picked.value ? props.url ?? '' : '', secret: '' });
const needsSecret = computed(() => picked.value === 'onlyoffice' || picked.value === 'eurooffice');
const kept = computed(() => props.secretSet && picked.value === props.selected);

function pick(id: string) {
  const s = props.found?.find((x) => x.kind === id && x.id);
  if (s) {
    emit('join', s);
    emit('close');
    return;
  }
  picked.value = id as Suite;
  Object.assign(form, { url: id === props.selected ? props.url ?? '' : '', secret: '' });
}

function connect() {
  const url = form.url.trim();
  if (!/^https?:\/\/[^/\s]+/.test(url)) {
    toast(url ? c('integrations.badUrl') : c('integrations.needUrl'), 'warn');
    shake(document.querySelector('#a-oourl'));
    return;
  }
  emit('save', { kind: picked.value!, url, secret: form.secret });
}

const actions = computed<WindowAction[]>(() => (picked.value ? [{
  label: c('integrations.connect'), labelKey: null, glyph: glyphComponent('IconLink'), primary: true, onClick: () => { connect(); return false; },
}] : []));
</script>

<template>
  <PickerWindow :class="PLAIN_PICKER" :title="c('integrations.pickOffice')" :items="items" :text="text" :actions="actions" :selected="picked ?? selected"
    @keydown.capture="keepLetters" @pick="pick" @back="picked = null" @close="emit('close')">
    <template v-if="picked" #default>
      <PickedHead :name="OFFICE_NAMES[picked]" :mark="OFFICE_MARKS[picked]" />
      <FieldRow :label="c('integrations.url')" :hint="c('integrations.urlTip')">
        <TextField id="a-oourl" v-model="form.url" placeholder="https://office.tower.lan" width="wide" spellcheck="false" autocomplete="off" mono />
      </FieldRow>
      <FieldRow v-if="needsSecret" :label="c('integrations.secret')" :hint="c('integrations.secretTip')">
        <PasswordField id="a-oosecret" v-model="form.secret" :placeholder="kept ? c('integrations.kept') : 'JWT_SECRET'" width="wide" autocomplete="new-password" :text="eyeWords()" />
      </FieldRow>
    </template>
  </PickerWindow>
</template>
