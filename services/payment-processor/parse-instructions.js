const validator = require('@app-core/validator');
const { throwAppError, ERROR_CODE } = require('@app-core/errors');
const { appLogger } = require('@app-core/logger');
const { PaymentMessages } = require('@app/messages');


const TRANSACTION_TYPES={
    DEBIT:"DEBIT",
    CREDIT:"CREDIT"
}
const ALLOWED_CURRENCIES=["NGN", "USD", "GBP", "GHS" ]

const STATUS_CODES = {
  SUCCESS: 'AP00',
  PENDING: 'AP02',
  INSUFFICIENT_FUNDS: 'AC01',
  SAME_ACCOUNT: 'AC02',
  ACCOUNT_NOT_FOUND: 'AC03',
  INVALID_ACCOUNT_ID: 'AC04',
  CURRENCY_MISMATCH: 'CU01',
  UNSUPPORTED_CURRENCY: 'CU02',
  INVALID_DATE: 'DT01',
  INVALID_AMOUNT: 'AM01',
  MISSING_KEYWORD: 'SY01',
  INVALID_KEYWORD: 'SY02',
  MALFORMED: 'SY03',
};
const spec = `root {
  accounts[] {
    id string
    balance number
    currency string
  }
  instruction string
}`;

const parsedSpec = validator.parse(spec);

function validateDateFormat(dateString){
    if (typeof dateString !== 'string' || dateString.length !== 10 
        || dateString[4] !== '-' || dateString[7] !== '-'){
        throwAppError(PaymentMessages.INVALID_DATE_FORMAT, ERROR_CODE.INVLDDATA);
    }
    const [year, month, day] = dateString.split('-');
    
    const yearInt = parseInt(year, 10);
    const monthInt = parseInt(month, 10);
    const dayInt = parseInt(day, 10);

    if(isNaN(yearInt) || isNaN(monthInt) || isNaN(dayInt)){
    throwAppError(PaymentMessages.INVALID_DATE_FORMAT, ERROR_CODE.INVLDDATA);    
    }

    if (monthInt < 1 || monthInt > 12 || dayInt < 1 || dayInt > 31) {
        throwAppError(PaymentMessages.INVALID_DATE_FORMAT, ERROR_CODE.INVLDDATA);
    }

    const utcDate=new Date(Date.UTC(yearInt,monthInt-1,dayInt))
    if(utcDate.getUTCFullYear() !== yearInt || utcDate.getUTCMonth()+1 !== monthInt || utcDate.getUTCDate() !== dayInt){
        throwAppError(PaymentMessages.INVALID_DATE_FORMAT, ERROR_CODE.INVLDDATA);
    }

    return dateString
}
function getTodayUTC() {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0'); 
    const day = String(now.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function determineTransactionStatus(dateString){
    if(!dateString){
     return {
            status:"successfull",
            status_code:STATUS_CODES.SUCCESS,
            status_reason:PaymentMessages.TRANSACTION_SUCCESSFUL
        }
    }
    const today=getTodayUTC();
    if(dateString > today){
        return {
            status:"pending",
            status_code:STATUS_CODES.PENDING,
            status_reason:PaymentMessages.TRANSACTION_PENDING
        }
    }

    return {
            status:"successfull",
            status_code:STATUS_CODES.SUCCESS,
            status_reason:PaymentMessages.TRANSACTION_SUCCESSFUL
        }

}


function parseTransactionInstruction(transaction,accounts){
    const parts=transaction.split(" ")
    
    // Checking for the transaction length => 11 (without schedule) || 13 (with schedule)
    if(parts.length !== 11 && parts.length !== 13){
        throwAppError(PaymentMessages.MALFORMED_INSTRUCTION,ERROR_CODE.INVLDDATA);
    }
    
    let dateString = null;
    if(parts.length === 13) {
        dateString = validateDateFormat(parts[12]);
    }
    
    const transactionType=parts[0].toUpperCase()
    let isDebitTransaction=false
    let isCreditTransaction=false

    if(transactionType === TRANSACTION_TYPES.DEBIT) {
        isDebitTransaction=true
    }
    else if(transactionType=== TRANSACTION_TYPES.CREDIT) {
        isCreditTransaction=true
    }
    if(isDebitTransaction) {
        return parseDebitTransaction(parts,accounts,dateString)
    }
    else if(isCreditTransaction){
        return parseCreditTransaction(parts,accounts,dateString)
    }
    else{
        throwAppError(PaymentMessages.INVALID_TRANSACTION_TYPE,ERROR_CODE.INVLDDATA);
    }
}

function parseDebitTransaction(parts,accounts,dateString){
    const amount = parseInt(parts[1]);
    const currency=parts[2]
    const debitAccountId = parts[5];
    const creditAccountId = parts[10]; 
    
    const statusObj=determineTransactionStatus(dateString)

    // Making transactions validation case-insensitive
    if (parts[3].toUpperCase() !== 'FROM' || parts[4].toUpperCase() !== 'ACCOUNT' || 
        parts[6].toUpperCase() !== 'FOR' || parts[7].toUpperCase() !== 'CREDIT' || 
        parts[8].toUpperCase() !== 'TO' || parts[9].toUpperCase() !== 'ACCOUNT') {
        throwAppError(PaymentMessages.INVALID_KEYWORD_ORDER, ERROR_CODE.INVLDDATA);
    }

    // If there's a date (13 parts), validate the "ON" keyword
    if(parts.length === 13 && parts[11].toUpperCase() !== "ON") {
        throwAppError(PaymentMessages.INVALID_KEYWORD_ORDER, ERROR_CODE.INVLDDATA);
    }

    if (isNaN(amount) || amount <= 0) {
        throwAppError(PaymentMessages.INVALID_AMOUNT, ERROR_CODE.INVLDDATA);
    }

    const debitAccObj=accounts.find(value=> value.id === debitAccountId)
    const creditAccObj=accounts.find(value=> value.id === creditAccountId)

    if(!debitAccObj || !creditAccObj){
        throwAppError(PaymentMessages.ACCOUNT_NOT_FOUND,ERROR_CODE.INVLDDATA)
    }
    if (debitAccObj.balance < amount) {
        throwAppError(PaymentMessages.INSUFFICIENT_FUNDS, ERROR_CODE.INVLDDATA);
    }

    return{
        type:"DEBIT",
        amount: amount,
        currency:currency.toUpperCase(),
        debitAccount: debitAccObj,
        creditAccount: creditAccObj,
        executeBy: dateString,
        status:statusObj.status,
        status_code:statusObj.status_code,
        status_reason:statusObj.status_reason
    }


}
function parseCreditTransaction(parts,accounts,dateString){
    const amount = parseFloat(parts[1]);
    const currency=parts[2]
    const creditAccountId = parts[5]; // Account receiving credit
    const debitAccountId = parts[10]; // Account being debited

    const statusObj=determineTransactionStatus(dateString)

   // CREDIT transaction format validation: CREDIT amount currency TO ACCOUNT creditAcc FOR DEBIT FROM ACCOUNT debitAcc [ON date]
   if (parts[3].toUpperCase() !== 'TO' || parts[4].toUpperCase() !== 'ACCOUNT' || 
        parts[6].toUpperCase() !== 'FOR' || parts[7].toUpperCase() !== 'DEBIT' || 
        parts[8].toUpperCase() !== 'FROM' || parts[9].toUpperCase() !== 'ACCOUNT') {
        throwAppError(PaymentMessages.INVALID_KEYWORD_ORDER, ERROR_CODE.INVLDDATA);
    }

    // If there's a date (13 parts), validate the "ON" keyword
    if(parts.length === 13 && parts[11].toUpperCase() !== "ON") {
        throwAppError(PaymentMessages.INVALID_KEYWORD_ORDER, ERROR_CODE.INVLDDATA);
    }

    if (isNaN(amount) || amount <= 0) {
        throwAppError(PaymentMessages.INVALID_AMOUNT, ERROR_CODE.INVLDDATA);
    }

    const debitAccObj=accounts.find(value=> value.id === debitAccountId)
    const creditAccObj=accounts.find(value=> value.id===creditAccountId)

    if(!debitAccObj || !creditAccObj){
        throwAppError(PaymentMessages.ACCOUNT_NOT_FOUND,ERROR_CODE.INVLDDATA)
    }
    if (debitAccObj.balance < amount) {
        throwAppError(PaymentMessages.INSUFFICIENT_FUNDS, ERROR_CODE.INVLDDATA);
    }


    return {
        type :"CREDIT",
        amount: amount,
        currency:currency.toUpperCase(),
        debitAccount: debitAccObj,
        creditAccount: creditAccObj,
        executeBy: dateString,
        status:statusObj.status,
        status_code:statusObj.status_code,
        status_reason:statusObj.status_reason
    }
}


async function parseInstruction(serviceData, options = {}) {
  let response;

  const data = validator.validate(serviceData, parsedSpec);

  try {

    const instruction = data.instruction.trim();
    const accounts = data.accounts;
    if(!instruction) {
        throwAppError(PaymentMessages.MALFORMED_INSTRUCTION, ERROR_CODE.INVLDDATA);
    }
    else if(!accounts.length) {
        throwAppError(PaymentMessages.MISSING_KEYWORD, ERROR_CODE.INVLDDATA);
    }
    else if(accounts.length < 2){
        throwAppError(PaymentMessages.MISSING_ACCOUNT_INFO, ERROR_CODE.INVLDDATA); 
    }
    else if(accounts.length > 2){
        throwAppError(PaymentMessages.INVALID_KEYWORD_ORDER, ERROR_CODE.INVLDDATA);
    }
    else if(accounts[0].id === accounts[1].id){
        throwAppError(PaymentMessages.SAME_ACCOUNT_ERROR,ERROR_CODE.INVLDDATA)
    }
    else if(typeof(accounts[0].id) !== 'string'){
        throwAppError(PaymentMessages.INVALID_ACCOUNT_ID,ERROR_CODE.INVLDDATA)
    }
    accounts.forEach((acc)=>{
        if((acc.balance === undefined || acc.balance === null) || !acc.id || !acc.currency){
            throwAppError(PaymentMessages.MISSING_ACCOUNT_INFO,ERROR_CODE.INVLDDATA)
        }

        if(typeof(acc.id) !== 'string'){
            throwAppError(PaymentMessages.INVALID_ACCOUNT_ID,ERROR_CODE.INVLDDATA)
        }
         if(acc.balance < 0) {
            throwAppError(PaymentMessages.NEGATIVE_BALANCE, ERROR_CODE.INVLDDATA)
        }
        if(typeof(acc.currency) !== 'string' || acc.currency.trim()==""){
            throwAppError(PaymentMessages.MISSING_ACCOUNT_INFO,ERROR_CODE.INVLDDATA)
        }
        if(!ALLOWED_CURRENCIES.includes(acc.currency.toUpperCase())){
            throwAppError(PaymentMessages.UNSUPPORTED_CURRENCY,ERROR_CODE.INVLDDATA)
        }      
    })
    
    if(accounts[0].currency.toUpperCase() !== accounts[1].currency.toUpperCase()){
        throwAppError(PaymentMessages.CURRENCY_MISMATCH,ERROR_CODE.INVLDDATA)
    }
      const processedAccounts = accounts.map((account) => ({
        accountId: account.id,
        availableBalance: account.balance,
        currency: account.currency,
    }));
    const transactionDetails=parseTransactionInstruction(instruction,accounts)

    response = {
        type: transactionDetails.type,
        amount: transactionDetails.amount,
        currency: transactionDetails.currency,
        debit_account: transactionDetails.debitAccount.id,
        credit_account: transactionDetails.creditAccount.id,
        execute_by: transactionDetails.executeBy,
        status: transactionDetails.status,
        status_reason: transactionDetails.status_reason,
        status_code: transactionDetails.status_code,
        accounts: processedAccounts,
    };
  } catch (error) {
    appLogger.errorX(error, 'parse-instruction-error');
    throw error;
  }

  return response;
}


module.exports = parseInstruction;