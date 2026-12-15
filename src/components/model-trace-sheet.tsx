import { Copy } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { loadTrace, prettyOutput, subscribeTraces, traceVersion } from '@/lib/model-trace';

/** Prototype drawer under the profile icon: the exact JSON sent to the model and the JSON it returned, in two tabs. */
export function ModelTraceSheet({ open, onOpenChange, lessonId, lessonTitle }: { open: boolean; onOpenChange: (open: boolean) => void; lessonId?: string | undefined; lessonTitle?: string | undefined }) {
  useSyncExternalStore(subscribeTraces, traceVersion, () => 0);
  const [picked, setPicked] = useState<number>();
  const trace = open ? loadTrace(lessonId) : undefined;
  const exchanges = trace?.exchanges ?? [];
  const index = picked !== undefined && picked < exchanges.length ? picked : exchanges.length - 1;
  const exchange = exchanges[index];
  const input = exchange ? JSON.stringify(exchange.request, null, 2) : '';
  const output = exchange ? prettyOutput(exchange.response) : '';
  const copy = (text: string) => { void navigator.clipboard.writeText(text).then(() => toast.success('JSON скопирован'), () => toast.error('Не удалось скопировать')); };
  const panel = (label: string, text: string, empty: string) => text
    ? <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex justify-end"><button type="button" className="ds-simple-brand-s" onClick={() => copy(text)}><Copy size={16} aria-hidden />Скопировать</button></div>
      <pre aria-label={label} tabIndex={0} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-[10px] bg-ds-bg-secondary p-4 font-mono text-xs leading-5 text-ds-default">{text}</pre>
    </div>
    : <p className="text-base leading-6 text-ds-secondary">{empty}</p>;
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" className="flex w-full flex-col gap-4 border-0 bg-white p-6 sm:max-w-[760px]">
      <SheetHeader>
        <SheetTitle className="ds-h4 pr-8">Обмен с моделью</SheetTitle>
        <SheetDescription className="text-sm leading-5 text-ds-secondary">{lessonId ? `Урок «${lessonTitle ?? ''}»` : 'Последний запрос'}{trace ? ` · ${new Date(trace.at).toLocaleString('ru-RU')}` : ''}</SheetDescription>
      </SheetHeader>
      {!exchange
        ? <p className="text-base leading-6 text-ds-secondary">{lessonId ? 'Для этого урока в этом браузере пока нет сохранённого обмена. Создайте, адаптируйте или перегенерируйте урок — запрос и ответ модели появятся здесь.' : 'Создайте урок — запрос и ответ модели появятся здесь.'}</p>
        : <>
          {exchanges.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Запросы к модели">
            {exchanges.map((e, i) => <button key={i} type="button" aria-pressed={i === index} className={`ds-btn ds-btn-sm ${i === index ? 'ds-btn-secondary' : 'ds-btn-outline'}`} onClick={() => setPicked(i)}>Запрос {i + 1}</button>)}
          </div>}
          <p className="text-sm leading-5 text-ds-secondary">Модель: {exchange.model}{exchanges.length > 1 ? ` · запрос ${index + 1} из ${exchanges.length}` : ''}</p>
          {exchange.error && <p role="alert" className="text-sm leading-5 text-[#fa3448]">Ошибка запроса: {exchange.error}</p>}
          <Tabs defaultValue="input" className="flex min-h-0 flex-1 flex-col gap-3">
            <TabsList className="h-auto self-start rounded-[10px] bg-ds-bg-secondary p-1">
              <TabsTrigger value="input" className="rounded-[8px] px-4 py-2 text-sm">Вход в модель</TabsTrigger>
              <TabsTrigger value="output" className="rounded-[8px] px-4 py-2 text-sm">Выход из модели</TabsTrigger>
            </TabsList>
            <TabsContent value="input" className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">{panel('JSON на входе в модель', input, 'Запрос не сохранён.')}</TabsContent>
            <TabsContent value="output" className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">{panel('JSON на выходе из модели', output, 'Модель не вернула ответ на этот запрос.')}</TabsContent>
          </Tabs>
        </>}
    </SheetContent>
  </Sheet>;
}
