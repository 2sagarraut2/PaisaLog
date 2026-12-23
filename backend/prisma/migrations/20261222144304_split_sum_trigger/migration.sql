-- Integrity: split lines of a transaction must sum exactly to its amount.
-- DEFERRABLE so the service can insert the parent + splits in any order within one tx.
CREATE OR REPLACE FUNCTION check_split_sum() RETURNS trigger AS $$
DECLARE
  total numeric;
  tx_amount numeric;
BEGIN
  SELECT COALESCE(SUM("amountPaise"), 0) INTO total
    FROM "TransactionSplit" WHERE "transactionId" = NEW."transactionId";
  SELECT "amountPaise" INTO tx_amount FROM "Transaction" WHERE id = NEW."transactionId";
  IF total <> tx_amount THEN
    RAISE EXCEPTION 'TransactionSplit sum % does not equal transaction amount %', total, tx_amount;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER split_sum_eq_total
  AFTER INSERT OR UPDATE ON "TransactionSplit"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_split_sum();
