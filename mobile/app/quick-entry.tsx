import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Screen, Field, Button, Chip, Card, Section, ErrorNote } from '../src/components/ui';
import { useTheme } from '../src/theme/tokens';
import { toPaise } from '../src/api/money';
import { goBack } from '../src/navigation';
import { useQuickParse, useAccounts, useCategories, useCreateTransaction, ParseProposal } from '../src/hooks/queries';

const DAY = 86400_000;

function paiseToDecimal(paise: string): string {
  const p = BigInt(paise);
  return `${p / 100n}.${(p % 100n).toString().padStart(2, '0')}`;
}

export default function QuickEntry() {
  const t = useTheme();
  const parse = useQuickParse();
  const create = useCreateTransaction();
  const { data: accounts } = useAccounts();
  const { data: cats } = useCategories();

  const [text, setText] = useState('');
  const [proposal, setProposal] = useState<ParseProposal | null>(null);

  // Editable confirmation form (prefilled from the proposal)
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [accountId, setAccountId] = useState<string | undefined>();
  const [occurredAt, setOccurredAt] = useState<string>(new Date().toISOString());

  const runParse = () => {
    if (!text.trim()) return;
    parse.mutate(text.trim(), {
      onSuccess: (p: ParseProposal) => {
        setProposal(p);
        setAmount(p.amountPaise ? paiseToDecimal(p.amountPaise) : '');
        setTitle(p.title);
        setCategoryId(p.categoryId ?? undefined);
        setOccurredAt(p.occurredAt);
        const usable = (accounts ?? []).filter((a) => a.status === 'ACTIVE');
        if (usable.length === 1) setAccountId(usable[0].id);
      },
    });
  };

  const dayChip = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10);
  const isTransfer = proposal?.kind === 'TRANSFER';
  const canPost =
    !!proposal && !isTransfer && !!title.trim() && toPaise(amount) !== null && !!accountId && !create.isPending;

  const post = () => {
    if (!canPost) return;
    create.mutate(
      { kind: proposal!.kind, title: title.trim(), amount, accountId, categoryId, occurredAt },
      { onSuccess: () => goBack() },
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Quick add', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text }} />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 48 }}>
        <Text style={{ fontSize: 13, color: t.muted, marginBottom: 8, lineHeight: 20 }}>
          Type it how you’d say it — “spent 250 on groceries yesterday”.
          Nothing is saved until you review and tap <Text style={{ color: t.text, fontWeight: '700' }}>Post</Text>.
        </Text>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="e.g. paid 1,250 to Decathlon on credit card last friday"
          placeholderTextColor={t.muted}
          multiline
          style={{
            backgroundColor: t.card, borderRadius: 14, borderWidth: 1, borderColor: t.line,
            padding: 14, color: t.text, fontSize: 15, minHeight: 76, textAlignVertical: 'top',
          }}
        />
        <View style={{ height: 12 }} />
        <ErrorNote error={parse.error} />
        <Button title={parse.isPending ? 'Reading…' : 'Parse it'} onPress={runParse} loading={parse.isPending} />

        {proposal && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, marginBottom: 4 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: t.text, flex: 1 }}>Review</Text>
              <View style={{ backgroundColor: proposal.confidence >= 70 ? t.chip : t.warning + '22', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ color: proposal.confidence >= 70 ? t.text : t.warning, fontSize: 12, fontWeight: '700' }}>
                  {proposal.confidence}% sure
                </Text>
              </View>
            </View>

            {isTransfer ? (
              <Card>
                <Text style={{ color: t.muted, fontSize: 13.5, lineHeight: 20, marginBottom: 10 }}>
                  That looks like a <Text style={{ color: t.text, fontWeight: '700' }}>transfer</Text>. Transfers move money
                  between two accounts atomically, so use the dedicated form.
                </Text>
                <Button title="Open transfer form" onPress={() => router.replace('/add-transfer')} />
              </Card>
            ) : (
              <>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 2 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="Amount (INR)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" compact />
                  </View>
                </View>
                <Field label="Title" value={title} onChangeText={setTitle} compact />

                <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>Category</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {(cats ?? [])
                    .filter((c) => (proposal.kind === 'INCOME' ? c.type === 'INCOME' : c.type === 'EXPENSE'))
                    .slice(0, 10)
                    .map((c) => (
                      <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
                    ))}
                </View>
                {!!proposal.needs.category && !categoryId && (
                  <Text style={{ color: t.warning, fontSize: 12, marginBottom: 10 }}>
                    {proposal.categoryName
                      ? <>Guessing “{proposal.categoryName}” — pick a category to be sure.</>
                      : 'Pick a category so reports can group this properly.'}
                  </Text>
                )}

                <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>Date</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                  <Chip label="Today" active={occurredAt.slice(0, 10) === dayChip(0)} onPress={() => setOccurredAt(new Date().toISOString())} />
                  <Chip label="Yesterday" active={occurredAt.slice(0, 10) === dayChip(1)} onPress={() => setOccurredAt(new Date(Date.now() - DAY).toISOString())} />
                  <Chip label="A week ago" active={occurredAt.slice(0, 10) === dayChip(7)} onPress={() => setOccurredAt(new Date(Date.now() - 7 * DAY).toISOString())} />
                </View>

                <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>From account *</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                  {(accounts ?? []).filter((a) => a.status === 'ACTIVE').map((a) => (
                    <Chip key={a.id} label={a.name} active={accountId === a.id} onPress={() => setAccountId(a.id)} />
                  ))}
                </View>
                {!accountId && (
                  <Text style={{ color: t.warning, fontSize: 12, marginBottom: 10 }}>
                    Pick the account this {proposal.kind.toLowerCase()} came out of — required to post.
                  </Text>
                )}

                <ErrorNote error={create.error} />
                <Button
                  title={create.isPending ? 'Posting…' : `Post ${proposal.kind.toLowerCase()} of ${amount ? '₹' + amount : '…'}`}
                  onPress={post}
                  loading={create.isPending}
                  disabled={!canPost}
                />
                <Button variant="ghost" title="Cancel" onPress={() => goBack()} />
              </>
            )}
          </>
        )}
        <View style={{ height: 30 }} />
      </ScrollView>
    </Screen>
  );
}
