// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IChainGaurdReports} from "./interfaces/IChainGaurdReports.sol";

/// @title ChainGaurdReports
/// @notice Stores submitted reports and their review status.
/// @dev The owner retains administrative control. A single registered receiver
///      may update report statuses as a narrowly-scoped automation operator.
contract ChainGaurdReports is IChainGaurdReports {
    error EmptyReason();
    error InvalidWallet();
    error ReportNotFound();
    error Unauthorized();
    error InvalidStatus();

    event ReportSubmitted(
        uint256 indexed reportId,
        address indexed wallet,
        address indexed reporter,
        string reason,
        string evidence
    );
    event ReportStatusUpdated(uint256 indexed reportId, Status status);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event AuthorisedReceiverUpdated(address indexed previousReceiver, address indexed newReceiver);

    address public override owner;
    address public authorisedReceiver;
    uint256 public nextReportId = 1;

    mapping(uint256 reportId => Report report) private reports;
    mapping(address wallet => uint256[] reportIds) private reportsByWallet;
    mapping(address reporter => uint256[] reportIds) private reportsByReporter;

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyOwnerOrReceiver() {
        if (msg.sender != owner && msg.sender != authorisedReceiver) {
            revert Unauthorized();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    /// @notice Submit a report against a wallet.
    /// @return reportId The newly assigned report identifier.
    function submitReport(
        address wallet,
        string calldata reason,
        string calldata evidence
    ) external returns (uint256 reportId) {
        if (wallet == address(0)) revert InvalidWallet();
        if (bytes(reason).length == 0) revert EmptyReason();

        reportId = nextReportId++;
        reports[reportId] = Report({
            id: reportId,
            wallet: wallet,
            reporter: msg.sender,
            reason: reason,
            evidence: evidence,
            status: Status.Pending,
            createdAt: block.timestamp
        });

        reportsByWallet[wallet].push(reportId);
        reportsByReporter[msg.sender].push(reportId);

        emit ReportSubmitted(reportId, wallet, msg.sender, reason, evidence);
    }

    /// @notice Set or replace the one receiver permitted to update report statuses.
    /// @dev Passing address(0) disables automated status updates.
    function setAuthorisedReceiver(address receiver) external onlyOwner {
        address previousReceiver = authorisedReceiver;
        authorisedReceiver = receiver;
        emit AuthorisedReceiverUpdated(previousReceiver, receiver);
    }

    /// @notice Update a report status, either as owner or registered receiver.
    /// @dev Pending is a creation state and cannot be set through this function.
    ///      This preserves the original contract's ability for an authorised
    ///      operator to correct a final status if required.
    function updateStatus(
        uint256 reportId,
        Status status
    ) external override onlyOwnerOrReceiver {
        if (reports[reportId].id == 0) revert ReportNotFound();
        if (status == Status.Pending) revert InvalidStatus();

        reports[reportId].status = status;
        emit ReportStatusUpdated(reportId, status);
    }

    function getReport(uint256 reportId) external view override returns (Report memory) {
        if (reports[reportId].id == 0) revert ReportNotFound();
        return reports[reportId];
    }

    function getReportIdsByWallet(
        address wallet
    ) external view returns (uint256[] memory) {
        return reportsByWallet[wallet];
    }

    function getReportIdsByReporter(
        address reporter
    ) external view returns (uint256[] memory) {
        return reportsByReporter[reporter];
    }

    /// @notice Transfer administrative ownership.
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert Unauthorized();

        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }
}
